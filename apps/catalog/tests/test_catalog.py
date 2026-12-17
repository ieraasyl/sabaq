"""Exercise the local Worker and D1 only."""

import json
from urllib.request import Request, urlopen

import pytest

from catalog.assets import export
from catalog.importer import extract, publish, verify

TERM = "spring-2027"
BASE = "http://localhost:8787/api/"


def api(path, payload=None):
    data = json.dumps(payload).encode() if payload else None
    headers = {"Content-Type": "application/json"}
    if payload:
        headers["X-Turnstile-Token"] = "XXXX.DUMMY.TOKEN.XXXX"
    with urlopen(Request(BASE + path, data=data, headers=headers), timeout=15) as response:
        return json.load(response)


@pytest.mark.integration
def test_reimport_preserves_catalog_and_share(tmp_path):
    folder, stamp = verify(TERM)
    catalog = extract(folder)
    publish(TERM, stamp, catalog, False)
    path = "catalog/" + TERM
    before = api(path)
    assert len(before) == 430
    assert api("rules/" + TERM + "/BBA314") == next(c["rules"] for c in catalog if c["id"] == "BBA314")
    plan = {
        "term": TERM,
        "courses": [{"id": "CSCI152", "sections": ["1L", "10Lb"]}, {"id": "ANT110", "sections": []}],
    }
    token = api("plans", plan)["url"].split("/")[-1]
    publish(TERM, stamp, catalog, False)
    assert api(path) == before
    assert api("plans/" + token) == plan

    # Browser reconstruction must agree with all legacy API courses, including priorities.
    export(tmp_path, False)
    status = json.loads((tmp_path / f"v1/{TERM}.json").read_bytes())
    rows = json.loads((tmp_path / f"objects/{status['asset']}.json").read_bytes())
    for course in rows:
        rules = course.pop("rules")
        if len(rules) == 1 and len(rules[0]["fields"]) == 7:
            course["priorities"] = rules[0]["fields"][3:]
        for section in course["sections"]:
            count = status["enrollment"].get(f"{course['id']}/{section['id']}")
            for meeting in section["meetings"]:
                meeting["enrolled"] = count
    assert rows == before
