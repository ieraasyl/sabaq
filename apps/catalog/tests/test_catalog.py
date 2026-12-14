"""Exercise the local Worker and D1 only."""

import json
from urllib.request import Request, urlopen

import pytest

from catalog.importer import extract, publish, verify

TERM = "spring-2027"
BASE = "http://localhost:8787/api/"


def api(path, payload=None):
    data = json.dumps(payload).encode() if payload else None
    with urlopen(
        Request(BASE + path, data=data, headers={"Content-Type": "application/json"}), timeout=15
    ) as response:
        return json.load(response)


@pytest.mark.integration
def test_reimport_preserves_catalog_and_share():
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
