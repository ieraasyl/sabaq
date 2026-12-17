"""Check the SQL that activates a catalog against an in-memory database."""

import json
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest

from catalog import importer
from catalog.importer import ROOT, active, digest, publish

SIZE = 20
STAMP = "2026-12-01T00:00:00Z"


def catalog(room="A", changed=SIZE):
    return [
        {
            "id": f"C{i:02}",
            "code": f"C {i}",
            "title": "Course",
            "us": 3,
            "credits": 6,
            "rules": [{"fields": ["priority"]}],
            "sections": [
                {
                    "id": "1L",
                    "component": "L",
                    "meetings": [{"day": "M", "enrolled": 0, "room": room if i < changed else "A"}],
                }
            ],
        }
        for i in range(SIZE)
    ]


class Database:
    def __init__(self, connection):
        self.connection = connection
        self.scripts = []
        self.validated = 0

    def execute(self, remote, *args):
        assert not remote
        if args[0] == "--file":
            self.scripts.append(Path(args[1]).read_text())
            self.run(self.scripts[-1])
            return
        return json.dumps([{"results": [dict(r) for r in self.connection.execute(args[-1])]}])

    def run(self, script):
        # D1 runs an imported file in one transaction.
        try:
            self.connection.executescript(f"BEGIN;{script}\nCOMMIT;")
        except sqlite3.Error:
            self.connection.rollback()
            raise

    def json_valid(self, value):
        self.validated += 1
        try:
            json.loads(value)
        except TypeError, ValueError:
            return 0
        return 1

    def dump(self):
        return list(self.connection.iterdump())

    def history(self):
        rows = self.connection.execute(
            "SELECT previous,version,count(*) FROM changes GROUP BY published"
        )
        return [tuple(row) for row in rows]


@pytest.fixture
def db(monkeypatch):
    with closing(sqlite3.connect(":memory:")) as connection:
        connection.row_factory = sqlite3.Row
        for migration in sorted((ROOT / "apps/api/drizzle").glob("*.sql")):
            connection.executescript(migration.read_text())
        connection.execute("DELETE FROM changes")
        connection.commit()
        database = Database(connection)
        connection.create_function("json_valid", 1, database.json_valid)
        monkeypatch.setattr(importer, "execute", database.execute)
        publish("test", STAMP, catalog(), False)
        yield database


@pytest.mark.parametrize("changed", [1, SIZE])
@pytest.mark.parametrize("automatic", [False, True])
def test_completeness_is_checked_once(db, changed, automatic):
    candidate = catalog("B", changed)
    baseline = (digest(catalog()), catalog()) if automatic else None
    db.validated = 0
    publish("test", STAMP, candidate, False, baseline=baseline)
    assert db.validated == 2 * SIZE
    assert db.history() == [(digest(catalog()), digest(candidate), changed)]


def test_corrupt_candidate_changes_nothing_visible(db):
    candidate = catalog("B")
    db.connection.execute(
        "INSERT INTO courses VALUES('test',?,?,'{}','invalid')", (digest(candidate), candidate[-1]["id"])
    )
    db.connection.commit()
    before = dict(active("test", False)[0])
    with pytest.raises(RuntimeError, match="activation failed"):
        publish("test", STAMP, candidate, False)
    assert dict(active("test", False)[0]) == before
    assert db.history() == []


def test_replayed_import_adds_nothing(db):
    publish("test", STAMP, catalog("B"), False)
    before = db.dump()
    db.run(db.scripts[-1])
    assert db.dump() == before


def test_interrupted_import_can_be_retried(db, monkeypatch):
    before = db.dump()
    run = db.run
    monkeypatch.setattr(db, "run", lambda script: run(script + "\nSELECT * FROM missing;"))
    with pytest.raises(sqlite3.OperationalError):
        publish("test", STAMP, catalog("B"), False)
    assert db.dump() == before
    monkeypatch.setattr(db, "run", run)
    publish("test", STAMP, catalog("B"), False)
    assert db.history() == [(digest(catalog()), digest(catalog("B")), SIZE)]


def test_concurrent_activation(db, monkeypatch):
    stale = active("test", False)
    publish("test", STAMP, catalog("B"), False)
    history = db.history()
    # An automatic sync yields to the version that won.
    with pytest.raises(RuntimeError, match="activation failed"):
        publish("test", STAMP, catalog("C"), False, baseline=(stale[0]["version"], stale[1]))
    assert active("test", False)[0]["version"] == digest(catalog("B"))
    assert db.history() == history
    # A manual import wins, without recording a comparison against a version it did not replace.
    with monkeypatch.context() as patch:
        patch.setattr(importer, "active", lambda term, remote: stale)
        publish("test", STAMP, catalog("C"), False)
    assert active("test", False)[0]["version"] == digest(catalog("C"))
    assert db.history() == history


def test_rollback_restores_and_records(db):
    a, b = catalog(), catalog("B", 3)
    for candidate in (b, a):
        publish("test", STAMP, candidate, False)
    assert digest(active("test", False)[1]) == digest(a)
    assert db.history() == [(digest(a), digest(b), 3), (digest(b), digest(a), 3)]
