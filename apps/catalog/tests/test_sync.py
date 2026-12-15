import json
import sqlite3
from contextlib import closing
from datetime import UTC, datetime
from email.message import Message
from pathlib import Path
from unittest.mock import MagicMock, Mock
from urllib.error import HTTPError

import pytest

from catalog import importer, registrar, sync
from catalog.importer import ROOT, digest, publish
from catalog.sync import active, approval_key, changes, prepare, release, retry_delay, review_reasons


def sample():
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


@pytest.fixture
def stamp():
    return datetime.now(UTC).isoformat(timespec="seconds")


@pytest.fixture
def db(monkeypatch, tmp_path, stamp):
    with closing(sqlite3.connect(":memory:")) as connection:
        connection.row_factory = sqlite3.Row
        for migration in sorted((ROOT / "apps/api/drizzle").glob("*.sql")):
            connection.executescript(migration.read_text())

        def execute(remote, *args):
            assert not remote
            if args[0] == "--file":
                connection.executescript(Path(args[1]).read_text())
                return
            return json.dumps([{"results": [dict(r) for r in connection.execute(args[-1])]}])

        monkeypatch.setattr(importer, "execute", execute)
        monkeypatch.setattr(sync, "verify", lambda term, root: (root, stamp))
        monkeypatch.delenv("GITHUB_OUTPUT", raising=False)
        monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)
        publish("test", "2026-01-01T00:00:00Z", sample(), False)
        yield connection


@pytest.fixture
def apply(db, tmp_path):
    def run(candidate):
        (tmp_path / "catalog.json").write_text(json.dumps(candidate))
        (tmp_path / "manifest.json").write_text(json.dumps({"catalogSha256": digest(candidate)}))
        release(tmp_path, "test", False)
        return active("test", False)

    return run


def test_retention_tracks_activation_order_per_term(db, stamp):
    publish("other", stamp, sample(), False)
    db.execute("INSERT INTO plans VALUES ('share', '{}', 42)")
    versions = []
    for room in ["A", "B", "C", "D", "D", "C", "E"]:
        candidate = sample()
        candidate[0]["sections"][0]["meetings"][0]["room"] = room
        version = digest(candidate)
        versions = [version] + [v for v in versions if v != version][:2]
        publish("test", stamp, candidate, False)
        saved = db.execute("SELECT DISTINCT version FROM courses WHERE term='test'")
        assert {row[0] for row in saved} == set(versions)
        history = db.execute("SELECT version,previous,older FROM terms WHERE term='test'").fetchone()
        assert [v for v in history if v] == versions
    assert active("other", False)[0]["version"] == digest(sample())
    assert db.execute("SELECT payload FROM plans WHERE id='share'").fetchone()[0] == "{}"


def test_download_spacing(tmp_path, monkeypatch):
    events = []

    def fetch(url, timeout):
        events.append("fetch")
        response = MagicMock()
        response.__enter__.return_value.read.return_value = (
            bytes.fromhex("d0cf11e0a1b11ae1") if "xls_school" in url else b"%PDF-"
        )
        response.__enter__.return_value.headers.get_filename.return_value = None
        return response

    monkeypatch.setattr(registrar, "timestamp", lambda path, title: None)
    monkeypatch.setattr(registrar, "urlopen", fetch)
    monkeypatch.setattr(registrar.time, "sleep", events.append)
    registrar.download(tmp_path / "spring-2027", 826)
    assert events == ["fetch", 10, "fetch", 10, "fetch"]


@pytest.mark.parametrize(("attempt", "seconds"), [(0, 30), (1, 60)])
def test_retry_backoff(attempt, seconds):
    assert retry_delay(ValueError(), attempt) == seconds


@pytest.mark.parametrize(
    ("status", "delay", "error"),
    [(429, "120", None), (503, "900", RuntimeError), (403, None, HTTPError)],
)
def test_http_backoff(status, delay, error):
    headers = Message()
    if delay:
        headers["Retry-After"] = delay
    with closing(HTTPError("", status, "", headers, None)) as response:
        if error:
            with pytest.raises(error):
                retry_delay(response, 0)
        else:
            assert retry_delay(response, 0) == 120


def test_corrupted_stage_is_rejected(db, tmp_path):
    (tmp_path / "manifest.json").write_text(json.dumps({"catalogSha256": digest(sample())}))
    (tmp_path / "catalog.json").write_text("[]")
    with pytest.raises(ValueError, match="checksum mismatch"):
        release(tmp_path, "test", False)


def test_order_and_generation_time_do_not_create_versions(apply, tmp_path):
    candidate = sample()[::-1]
    candidate[0]["sections"][0]["meetings"].reverse()
    state, _ = apply(candidate)
    assert state["version"] == digest(sample())
    assert state["stamp"] == "2026-01-01T00:00:00Z"
    assert state["checked"] is not None
    assert not (tmp_path / "changes.json").exists()


def test_routine_update_and_concurrent_write(apply, tmp_path, stamp):
    candidate = sample()
    candidate[0]["sections"][0]["meetings"][0]["room"] = "O'Brien"
    state, saved = apply(candidate)
    assert state["stamp"] == stamp
    assert digest(saved) == digest(candidate)
    assert json.loads((tmp_path / "changes.json").read_text())["sections"]["modified"] == ["0 1L"]
    with pytest.raises(RuntimeError):
        publish("test", stamp, sample(), False, expected=digest(sample()))
    assert active("test", False)[0]["version"] == digest(candidate)


def test_hold_removals_without_marking_verified(apply, tmp_path):
    with pytest.raises(RuntimeError, match="Review"):
        apply(sample()[1:])
    state, _ = active("test", False)
    assert state["version"] == digest(sample())
    assert state["checked"] is None
    assert (tmp_path / "changes.json").exists()


def test_approval_is_bound_to_both_versions(apply, tmp_path):
    candidate = sample()[1:]
    with pytest.raises(RuntimeError):
        apply(candidate)
    before, after = digest(sample()), digest(candidate)
    for key in (approval_key("old", after), approval_key(before, "other")):
        with pytest.raises(ValueError):
            release(tmp_path, "test", False, key)
    release(tmp_path, "test", False, approval_key(before, after))
    assert active("test", False)[0]["version"] == after


def test_stale_download_cannot_advance_check_time(apply, monkeypatch):
    monkeypatch.setattr(sync, "verify", lambda term, root: (root, "2020-01-01T00:00:00Z"))
    with pytest.raises(ValueError, match="publication window"):
        apply(sample())
    assert active("test", False)[0]["checked"] is None


def test_bulk_enrollment_is_routine_but_mass_changes_are_held():
    before, candidate = sample(), sample()
    for course in candidate:
        course["sections"][0]["meetings"][0]["enrolled"] = 12
    assert not review_reasons(before, candidate, changes(before, candidate))
    for course in candidate:
        course["sections"][0]["meetings"][0]["room"] = "new"
    assert review_reasons(before, candidate, changes(before, candidate))


def test_retries_complete_download(tmp_path, monkeypatch):
    download = Mock()
    sleep = Mock()
    (tmp_path / "manifest.json").write_text("{}")
    monkeypatch.setattr(sync, "verify", lambda term, root: (root, None))
    monkeypatch.setattr(sync, "download", download)
    monkeypatch.setattr(sync.time, "sleep", sleep)
    monkeypatch.setattr(
        sync, "extract", Mock(side_effect=[ValueError("mismatch"), ValueError("mismatch"), sample()])
    )
    assert prepare(tmp_path, "test", 826) == sample()
    assert download.call_count == 3
    assert sleep.call_count == 2


@pytest.mark.parametrize("held", [False, True])
def test_local_sync(monkeypatch, tmp_path, held):
    directory = tmp_path / "sync"
    directory.mkdir()
    snapshot = directory / "snapshot"
    monkeypatch.setattr("sys.argv", ["sync", "--local"])
    monkeypatch.setattr(
        sync.subprocess, "check_output", Mock(return_value="TERM_SLUG=test\nREGISTRAR_ID=42\n")
    )
    monkeypatch.setattr(sync, "mkdtemp", Mock(return_value=str(directory)))
    monkeypatch.setattr(sync, "verify", Mock())
    download = Mock()
    publish_local = Mock(side_effect=RuntimeError("review") if held else None)
    monkeypatch.setattr(sync, "prepare", download)
    monkeypatch.setattr(sync, "release", publish_local)

    if held:
        with pytest.raises(RuntimeError, match="review"):
            sync.main()
        assert snapshot.is_dir()
    else:
        sync.main()
        assert not directory.exists()
    download.assert_called_once_with(snapshot, "test", 42)
    publish_local.assert_called_once_with(snapshot, "test", remote=False)
