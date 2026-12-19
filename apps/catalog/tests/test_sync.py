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
from catalog.importer import ROOT, active, course_changes, digest, publish
from catalog.sync import prepare, release, retry_delay


def sample():
    return [
        {
            "id": str(i),
            "code": str(i),
            "title": "Course",
            "us": 3,
            "credits": 6,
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


def recorded(db):
    rows = db.execute("SELECT * FROM changes WHERE term='test' ORDER BY published,course")
    return [dict(row, payload=json.loads(row["payload"])) for row in rows]


def moved(room="C"):
    candidate = sample()
    candidate[0]["sections"][0]["meetings"][0]["room"] = room
    return candidate


def test_history_records_each_activation_once(db, stamp):
    a, b = sample(), moved()
    for candidate in [b, b, a]:
        publish("test", stamp, candidate, False)
    rows = recorded(db)
    assert [(r["previous"], r["version"]) for r in rows] == [
        (digest(a), digest(b)),
        (digest(b), digest(a)),
    ]
    side = {"code": "0", "title": "Course", "us": 3, "credits": 6}
    before, after = (side | {"sections": c[0]["sections"]} for c in (a, b))
    assert rows[0]["payload"] == {"before": before, "after": after}
    assert rows[1]["payload"] == {"before": after, "after": before}
    assert {r["stamp"] for r in rows} == {stamp}


def test_history_ignores_noise(db, stamp):
    candidate = sample()
    candidate[0]["rules"][0] |= {"page": 2, "context": "moved"}
    meetings = candidate[0]["sections"][0]["meetings"]
    meetings[0] |= {"enrolled": 12, "room": "A - cap:40"}
    meetings.reverse()
    publish("test", stamp, candidate, False)
    assert active("test", False)[0]["version"] == digest(candidate)
    assert recorded(db) == []


def test_incomplete_candidate_records_nothing(db, stamp):
    with pytest.raises(RuntimeError, match="activation failed"):
        publish("test", stamp, [*moved(), sample()[1]], False)
    assert recorded(db) == []


def test_course_changes():
    before, after = sample()[:3], sample()[1:4]
    after[0]["rules"][0]["fields"] = ["changed"]
    after[1]["sections"].append({"id": "2L", "component": "L", "meetings": []})
    changes = dict(course_changes(before, after))
    assert list(changes) == ["0", "1", "2", "3"]
    assert changes["0"]["after"] is None and changes["3"]["before"] is None
    assert changes["0"]["before"]["sections"] == before[0]["sections"]
    assert [changes["1"][k]["rules"] for k in ("before", "after")] == [["priority"], ["changed"]]
    assert changes["1"]["after"]["sections"] == []
    assert changes["2"]["before"]["sections"] == []
    assert [s["id"] for s in changes["2"]["after"]["sections"]] == ["2L"]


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


def test_routine_update_and_concurrent_write(db, apply, tmp_path, stamp):
    candidate = sample()
    candidate[0]["sections"][0]["meetings"][0]["room"] = "O'Brien"
    state, saved = apply(candidate)
    assert state["stamp"] == stamp
    assert digest(saved) == digest(candidate)
    assert json.loads((tmp_path / "changes.json").read_text())["sections"]["modified"] == ["0 1L"]
    with pytest.raises(RuntimeError):
        publish("test", stamp, sample(), False, baseline=(digest(sample()), sample()))
    assert active("test", False)[0]["version"] == digest(candidate)
    assert [row["course"] for row in recorded(db)] == ["0"]


def test_publish_registrar_changes_of_any_size(apply, tmp_path):
    candidate = sample()[40:]
    for course in candidate:
        course["rules"] = [{"fields": ["new"]}]
        course["sections"][0]["meetings"][0]["room"] = "new"
    state, saved = apply(candidate)
    assert state["version"] == digest(candidate)
    assert state["checked"] is not None
    assert digest(saved) == digest(candidate)
    assert len(json.loads((tmp_path / "changes.json").read_text())["courses"]["removed"]) == 40


def test_stale_download_cannot_advance_check_time(apply, monkeypatch):
    monkeypatch.setattr(sync, "verify", lambda term, root: (root, "2020-01-01T00:00:00Z"))
    with pytest.raises(ValueError, match="publication window"):
        apply(sample())
    assert active("test", False)[0]["checked"] is None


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


@pytest.mark.parametrize("failed", [False, True])
def test_local_sync(monkeypatch, tmp_path, failed):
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
    publish_local = Mock(side_effect=RuntimeError("publish") if failed else None)
    monkeypatch.setattr(sync, "prepare", download)
    monkeypatch.setattr(sync, "release", publish_local)

    if failed:
        with pytest.raises(RuntimeError, match="publish"):
            sync.main()
        assert snapshot.is_dir()
    else:
        sync.main()
        assert not directory.exists()
    download.assert_called_once_with(snapshot, "test", 42)
    publish_local.assert_called_once_with(snapshot, "test", remote=False)


def test_enrollment_updates_without_a_new_version(apply, db, tmp_path):
    candidate = sample()
    for meeting in candidate[0]["sections"][0]["meetings"]:
        meeting["enrolled"] = 23.0
    state, _ = apply(candidate)
    assert state["version"] == digest(sample())
    assert state["checked"] is not None
    assert not (tmp_path / "changes.json").exists()
    counts = json.loads(db.execute("SELECT enrollment FROM terms WHERE term='test'").fetchone()[0])
    assert (counts["0/1L"], counts["1/1L"]) == (23, 0)
    candidate[0]["sections"][0]["meetings"][0]["room"] = "new"
    candidate[1]["sections"][0]["meetings"][0]["enrolled"] = 7
    apply(candidate)
    assert json.loads((tmp_path / "changes.json").read_text())["sections"]["modified"] == ["0 1L"]
    counts = json.loads(db.execute("SELECT enrollment FROM terms WHERE term='test'").fetchone()[0])
    assert (counts["0/1L"], counts["1/1L"]) == (23, 7)


def test_instructor_formatting_preserves_real_changes():
    before, after = sample()[:1], sample()[:1]
    old = before[0]["sections"][0]["meetings"][0]
    new = after[0]["sections"][0]["meetings"][0]
    old["faculty"] = "Castro Castilla, Alejandro Javier"
    new["faculty"] = "Alejandro Javier Castro Castilla"
    assert not list(course_changes(before, after))
    new["room"] = "C"
    assert dict(course_changes(before, after))["0"]["after"]["sections"] == after[0]["sections"]
    new.update(room="A", faculty="Jessica Neafie")
    assert list(course_changes(before, after))


def test_history_summary_excludes_metadata_and_name_formatting():
    before, after = sample()[:3], sample()[:3]
    before[0]["sections"][0]["meetings"][0]["faculty"] = "Neafie, Jessica"
    after[0]["sections"][0]["meetings"][0]["faculty"] = "Jessica Neafie"
    after[0]["rules"][0]["page"] = 2
    after[1]["rules"][0]["fields"] = ["new priority"]
    after[1]["sections"][0]["meetings"][0]["room"] = "C"
    after[2]["id"] = "3"
    assert sync.changes(before, after)["rules"] == ["0", "1"]
    assert sync.history_summary(before, after)[1:] == [
        "- Courses added: 1",
        "- Courses removed: 1",
        "- Courses modified: 1",
        "- Sections added: 1",
        "- Sections removed: 1",
        "- Sections modified: 1",
        "- Rules changed: 1",
    ]


@pytest.mark.parametrize("recovers", [True, False])
def test_schedule_mismatch_per_attempt(tmp_path, monkeypatch, recovers):
    (tmp_path / "manifest.json").write_text("{}")
    monkeypatch.setattr(sync, "download", Mock())
    monkeypatch.setattr(sync, "verify", lambda term, root: (root, None))
    monkeypatch.setattr(sync.time, "sleep", Mock())
    row = ["S", "UG", "A", "1L", "Title", "3", "6", "start", "end", "M", "time", "0", "2", "A", "B"]
    attempts = iter(["1", "2", "3"])

    def mismatch(folder):
        count = next(attempts)
        if recovers and count == "3":
            return sample()
        importer.reconcile([row], [row[:11] + [count] + row[12:]])

    monkeypatch.setattr(sync, "extract", mismatch)
    if recovers:
        assert prepare(tmp_path, "test", 826) == sample()
        assert not (tmp_path / "mismatches.json").exists()
    else:
        with pytest.raises(importer.ScheduleMismatch):
            prepare(tmp_path, "test", 826)
        assert not (tmp_path / "catalog.json").exists()

    for attempt in range(1, 3 if recovers else 4):
        folder = tmp_path if attempt == 3 else tmp_path / f"attempt-{attempt}"
        report = json.loads((folder / "mismatches.json").read_text())
        assert report["xlsOnly"] == report["pdfOnly"] == 1
        (meeting,) = report["meetings"]
        assert meeting["differentFields"] == ["enrollment"]
        assert meeting["xls"][0]["enrollment"] == 0
        assert meeting["pdf"][0]["enrollment"] == attempt
