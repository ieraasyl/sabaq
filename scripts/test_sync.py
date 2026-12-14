import json
import sqlite3
import tempfile
import unittest
from copy import deepcopy
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import patch

from catalog import ROOT, digest, publish, reconcile
from sync import active, approval_key, changes, prepare, release, review_reasons


def fixture():
    return [
        {
            "id": str(i),
            "rules": [{"fields": ["priority"]}],
            "sections": [
                {
                    "id": "1L",
                    "component": "L",
                    "meetings": [
                        {"day": "M", "enrolled": 0, "room": "A"},
                        {"day": "F", "enrolled": 0, "room": "B"},
                    ],
                }
            ],
        }
        for i in range(50)
    ]


class SyncTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        (self.root / "manifest.json").write_text("{}")
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        for migration in sorted((ROOT / "apps/api/drizzle").glob("*.sql")):
            self.db.executescript(migration.read_text())

        def execute(remote, *args):
            self.assertFalse(remote)
            if args[0] == "--file":
                self.db.executescript(Path(args[1]).read_text())
                return
            return json.dumps([{"results": [dict(r) for r in self.db.execute(args[-1])]}])

        self.enterContext(patch("catalog.execute", side_effect=execute))
        self.stamp = datetime.now(UTC).isoformat(timespec="seconds")
        self.enterContext(patch("sync.verify", return_value=(self.root, self.stamp)))
        self.before = fixture()
        publish("test", "2026-01-01T00:00:00Z", self.before, False)

    def apply(self, candidate):
        (self.root / "catalog.json").write_text(json.dumps(candidate))
        (self.root / "manifest.json").write_text(json.dumps({"catalogSha256": digest(candidate)}))
        release(self.root, "test", False)
        return active("test", False)

    def test_corrupted_stage_is_rejected(self):
        (self.root / "manifest.json").write_text(json.dumps({"catalogSha256": digest(self.before)}))
        (self.root / "catalog.json").write_text("[]")
        with self.assertRaisesRegex(ValueError, "checksum mismatch"):
            release(self.root, "test", False)

    def test_order_and_generation_time_do_not_create_versions(self):
        candidate = fixture()[::-1]
        candidate[0]["sections"][0]["meetings"].reverse()
        state, _ = self.apply(candidate)
        self.assertEqual(state["version"], digest(self.before))
        self.assertEqual(state["stamp"], "2026-01-01T00:00:00Z")
        self.assertIsNotNone(state["checked"])
        self.assertFalse((self.root / "changes.json").exists())

    def test_routine_update_and_concurrent_write(self):
        candidate = fixture()
        candidate[0]["sections"][0]["meetings"][0]["room"] = "O'Brien"
        state, saved = self.apply(candidate)
        self.assertEqual(state["stamp"], self.stamp)
        self.assertEqual(digest(saved), digest(candidate))
        self.assertEqual(
            json.loads((self.root / "changes.json").read_text())["sections"]["modified"], ["0 1L"]
        )
        with self.assertRaises(RuntimeError):
            publish("test", self.stamp, self.before, False, expected=digest(self.before))
        self.assertEqual(active("test", False)[0]["version"], digest(candidate))

    def test_hold_removals_without_marking_verified(self):
        with self.assertRaisesRegex(RuntimeError, "Review"):
            self.apply(self.before[1:])
        state, _ = active("test", False)
        self.assertEqual(state["version"], digest(self.before))
        self.assertIsNone(state["checked"])
        self.assertTrue((self.root / "changes.json").exists())

    def test_approval_is_bound_to_both_versions(self):
        candidate = self.before[1:]
        with self.assertRaises(RuntimeError):
            self.apply(candidate)
        for key in (approval_key("old", digest(candidate)), approval_key(digest(self.before), "other")):
            with self.assertRaises(ValueError):
                release(self.root, "test", False, key)
        release(self.root, "test", False, approval_key(digest(self.before), digest(candidate)))
        self.assertEqual(active("test", False)[0]["version"], digest(candidate))

    def test_stale_download_cannot_advance_check_time(self):
        with (
            patch("sync.verify", return_value=(self.root, "2020-01-01T00:00:00Z")),
            self.assertRaisesRegex(ValueError, "publication window"),
        ):
            self.apply(self.before)
        self.assertIsNone(active("test", False)[0]["checked"])

    def test_bulk_enrollment_is_routine_but_mass_changes_are_held(self):
        candidate = deepcopy(self.before)
        for course in candidate:
            course["sections"][0]["meetings"][0]["enrolled"] = 12

        def reasons():
            return review_reasons(self.before, candidate, changes(self.before, candidate))

        self.assertFalse(reasons())
        for course in candidate:
            course["sections"][0]["meetings"][0]["room"] = "new"
        self.assertTrue(reasons())

    def test_reconcile_counts_and_complete_rows(self):
        row = ["S", "UG", "A", "1L", "Title", "3", "6", "start", "end", "M", "time", "0", "2", "A", "B"]
        other = row[:-2] + ["C", "D"]
        reconcile([row, other], [other, row])
        with self.assertRaises(ValueError):
            reconcile([row, row], [row])
        with self.assertRaises(ValueError):
            reconcile([row, other], [row[:-1] + ["D"], other[:-1] + ["B"]])

    @patch("sync.time.sleep")
    @patch("sync.download")
    @patch("sync.extract", side_effect=[ValueError("mismatch"), ValueError("mismatch"), fixture()])
    def test_retries_complete_download(self, extract, download, sleep):
        self.assertEqual(prepare(self.root, "test", 826), self.before)
        self.assertEqual(download.call_count, 3)
        self.assertEqual(sleep.call_count, 2)


if __name__ == "__main__":
    unittest.main()
