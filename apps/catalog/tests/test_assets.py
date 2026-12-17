import hashlib
import json

import pytest

from catalog import assets
from catalog.importer import digest


@pytest.fixture
def source(monkeypatch):
    course = {
        "id": "ANT110",
        "sections": [{"id": "1L", "meetings": [{"enrolled": 1}]}],
        "rules": [{"fields": ["", "", "", "SSH", "", "", ""]}],
    }
    term = {
        "term": "spring-2027",
        "version": digest([course]),
        "enrollment": '{"ANT110/1L":20}',
        "stamp": "2026-12-12T09:00:00+05:00",
        "checked": None,
        "changed": None,
    }

    def query(remote, sql):
        assert not remote
        if "FROM terms" in sql:
            return [term]
        assert "FROM courses" in sql and term["version"] in sql
        details = {key: val for key, val in course.items() if key != "rules"}
        return [{"details": json.dumps(details), "rules": json.dumps(course["rules"])}]

    monkeypatch.setattr(assets, "query", query)
    return course, term


def test_export_and_enrollment_refresh(tmp_path, source):
    course, term = source
    assets.export(tmp_path, False)
    status = tmp_path / "v1/spring-2027.json"
    info = json.loads(status.read_bytes())
    assert info["enrollment"] == {"ANT110/1L": 20}
    key = info["asset"]
    body = (tmp_path / f"objects/{key}.json").read_bytes()
    headers = (tmp_path / "_headers").read_text()
    assert f"/objects/{key}.json" in headers
    assert "/objects/*" not in headers
    assert key == hashlib.sha256(body).hexdigest()
    row = json.loads(body)[0]
    assert row["rules"] == course["rules"]
    assert row["sections"][0]["meetings"][0]["enrolled"] is None
    term["enrollment"] = "{}"
    assets.export(tmp_path, False)
    assert json.loads(status.read_bytes()) == dict(info, enrollment={})
    assert len(list(tmp_path.rglob("*.json"))) == 2


def test_legacy_catalog_and_incomplete_snapshot(tmp_path, source):
    course, term = source
    term.update(version=assets.legacy_digest([course]), enrollment=None)
    assets.export(tmp_path, False)
    status = tmp_path / "v1/spring-2027.json"
    before = status.read_bytes()
    assert json.loads(before)["enrollment"] == {"ANT110/1L": 1}
    course["title"] = "unexpected"
    with pytest.raises(ValueError, match="Incomplete catalog"):
        assets.export(tmp_path, False)
    assert status.read_bytes() == before


def test_refuse_unrelated_files(tmp_path, source):
    (tmp_path / "schedule.pdf").write_bytes(b"private")
    with pytest.raises(ValueError, match="clean directory"):
        assets.export(tmp_path, False)
