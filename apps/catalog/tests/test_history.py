import json

import pytest

from catalog.history import ACTIVE, ACTIVE_ID, TERMS, aliases, latest
from catalog.importer import ROOT, Requirement, key, requirement_rows, schedule_courses, schedule_rows


def row(code: str, pre: str, title: str = "Writing"):
    rule: Requirement = {
        "metadata": (key(title), 3, 6),
        "fields": [pre, "", "", "", "", "", ""],
        "page": 1,
        "context": "",
    }
    return code, title, rule


def test_removed_changed_and_conflicting_requirements_supersede_older_reports():
    seen = set()
    new = [
        row("WCS 210/ASC 200", ""),
        row("WCS 300", "New"),
        row("WCS 301", "Conflicting"),
        row("WCS 301", "Other"),
    ]
    assert latest(new, seen) == [
        {
            "code": "WCS 210/ASC 200",
            "title": "Writing",
            "fields": ["", "", "", "", "", "", ""],
            "us": 3,
            "credits": 6,
        },
        {
            "code": "WCS 300",
            "title": "Writing",
            "fields": ["New", "", "", "", "", "", ""],
            "us": 3,
            "credits": 6,
        },
    ]
    assert not latest([row(c, "Old") for c in ("asc200", "WCS210", "WCS 300", "WCS 301")], seen)


def test_single_letter_suffixes_are_not_cross_listings():
    assert aliases("NUR 212/L") == {"NUR212/L"}
    assert aliases("NUR 213/C") == {"NUR213/C"}
    assert aliases("WCS 210 / ASC 200") == {"WCS210", "ASC200"}


def test_identical_aliases_appear_once_and_missing_titles_fail():
    seen = set()
    rows = [row("ASC 200", "A"), row("WCS 210/ASC 200", "A")]
    assert latest(rows, seen) == [
        {
            "code": "WCS 210/ASC 200",
            "title": "Writing",
            "fields": ["A", "", "", "", "", "", ""],
            "us": 3,
            "credits": 6,
        }
    ]
    with pytest.raises(ValueError, match="Missing course"):
        latest([row("ASC 300", "B", "")], seen)


def test_current_listings_include_only_unscheduled_courses_with_published_rules():
    history = json.loads((ROOT / "data" / "prerequisite-history.json").read_text())
    current = history["terms"][0]
    assert current["id"] == ACTIVE_ID
    assert current["term"] == ACTIVE.replace("-", " ").title()
    folder = ROOT / "data" / ACTIVE
    scheduled = schedule_courses(schedule_rows(folder / "schedule.xls"))
    live = {alias for c in scheduled for alias in aliases(c["code"])}
    expected = {
        code: rule["fields"]
        for code, _, rule in requirement_rows(folder / "requirements.pdf")
        if not aliases(code) & live and any(rule["fields"])
    }
    assert {c["code"]: c["fields"] for c in current["courses"]} == expected


def test_archive_is_in_order_and_disjoint_from_current_report():
    history = json.loads((ROOT / "data" / "prerequisite-history.json").read_text())
    assert history["forTerm"] == ACTIVE
    past = history["terms"][1:]
    assert [(t["id"], t["term"]) for t in past] == list(TERMS.items())
    seen = set()
    for code, _, _ in requirement_rows(ROOT / "data" / ACTIVE / "requirements.pdf"):
        seen.update(aliases(code))
    for term in past:
        for course in term["courses"]:
            codes = aliases(course["code"])
            assert not seen & codes
            assert course["title"] and len(course["fields"]) == 7
            seen.update(codes)

    schedules = history["schedules"]
    assert {term for c in schedules for term in c["terms"]} == set(TERMS)
    assert all(c["terms"] == [t for t in TERMS if t in c["terms"]] for c in schedules)
    if ACTIVE == "spring-2027":
        econ = next(c for c in schedules if c["code"] == "ECON 318")
        assert econ["terms"] == [804, 763]
        assert any(c["code"] == "ECON 318" for c in past[0]["courses"])


def test_each_schedule_matches_its_index_and_contains_sections():
    history = json.loads((ROOT / "data" / "prerequisite-history.json").read_text())
    for term in TERMS:
        path = ROOT / "data" / "history" / f"schedule-{term}.json"
        courses = json.loads(path.read_text())
        expected = [(c["code"], c["title"]) for c in history["schedules"] if term in c["terms"]]
        assert [(c["code"], c["title"]) for c in courses] == expected
        assert len({c["id"] for c in courses}) == len(courses)
        for course in courses:
            assert course["sections"]
            assert all(s["meetings"] for s in course["sections"])


def test_fall_2026_cross_listing_includes_seminars_under_the_shorter_code():
    courses = json.loads((ROOT / "data" / "history" / "schedule-825.json").read_text())
    writing = next(c for c in courses if c["code"] == "WCS 210/ASC 200")
    assert {s["id"] for s in writing["sections"]} == {f"{i}L" for i in range(1, 40)} | {"1S", "2S"}
