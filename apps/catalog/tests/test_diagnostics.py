import pytest

from catalog.diagnostics import balance, diagnose, inspect, overlap, render
from catalog.importer import extract, verify


def meeting(day="M", a: int | None = 540, b: int | None = 600, **changes):
    return {
        "day": day,
        "a": a,
        "b": b,
        "start": "2027-01-11",
        "end": "2027-04-23",
        "online": False,
        "faculty": "",
        "room": "",
        "enrolled": 0.0,
        "capacity": 30.0,
        **changes,
    }


ONLINE = meeting("", None, None, online=True)


def section(id, *meetings):
    return {"id": id, "component": id.lstrip("0123456789"), "meetings": list(meetings)}


def course(*sections, id="TEST101", code="TEST 101", corequisite=""):
    fields = ["", corequisite, "", "", "", "", ""]
    return {"id": id, "code": code, "sections": list(sections), "rules": [{"fields": fields}]}


@pytest.mark.parametrize(
    "other,expected",
    [
        (meeting(a=570, b=630), True),
        (meeting(a=600, b=660), False),
        (meeting("T"), False),
        (ONLINE, False),
        (meeting(start="2027-04-24", end="2027-05-10"), False),
        # The ranges share Tuesday through Friday, but no Monday.
        (meeting(start="2027-04-20", end="2027-05-10"), False),
        (meeting(start="2027-04-19", end="2027-05-10"), True),
    ],
)
def test_overlap_needs_a_shared_date(other, expected):
    assert overlap(meeting(), other) is expected
    assert overlap(other, meeting()) is expected


def test_identical_times_ignore_people_but_not_dates():
    result = inspect(
        course(
            section("3L", meeting("W"), meeting()),
            section("1L", meeting(faculty="A"), meeting("W")),
            section("2L", meeting(end="2027-03-01"), meeting("W")),
            section("1R", meeting("F")),
            section("4Lb", ONLINE),
            section("5Lb", ONLINE),
        )
    )
    assert result["pattern"] == "L + Lb + R"
    assert result["identical"] == {"L": [["1L", "3L"]]}
    assert (result["choices"], result["distinct"]) == (6, 2)


def test_untimed_sections():
    result = inspect(
        course(section("1L", ONLINE), section("1R", ONLINE, meeting()), section("2R", meeting("T")))
    )
    assert result["untimed"] == ["1L"]
    assert result["all_untimed"] == ["L"]
    assert result["partly_untimed"] == ["1R"]


def test_overlaps_within_and_between_components():
    result = inspect(
        course(
            section("1L", meeting(), meeting(a=570, b=630)),
            section("2L", meeting()),
            section("1R", meeting()),
            section("2R", meeting("T")),
        )
    )
    assert result["self_overlaps"] == ["1L"]
    # Alternative lectures may overlap because only one is taken.
    assert result["clashes"] == [("1L", "1R"), ("2L", "1R")]
    assert (result["choices"], result["feasible"]) == (4, 2)
    blocked = inspect(course(section("1L", meeting()), section("1R", meeting())))
    assert blocked["feasible"] == 0


def test_seat_balance():
    lecture = section("1L", meeting(capacity=60.0))
    labs = [section("1Lb", meeting("T")), section("2Lb", meeting("W"))]
    assert balance(inspect(course(lecture, *labs))) == "equal"
    assert balance(inspect(course(lecture, labs[0]))) == "different"
    assert balance(inspect(course(lecture, section("1R", meeting(capacity=None))))) == "unknown"


def test_report():
    lab = course(
        section("1Lb", meeting()),
        id="TEST101L",
        code="TEST 101L",
        corequisite="SAME 101 Basics (1) (C and above) OR GONE 200 Old (2) (C and above)",
    )
    lecture = course(section("1L", meeting()), section("2L", meeting("T")), code="TEST 101/SAME 101")
    report = diagnose([lab, lecture])
    assert report["patterns"] == {"L": 1, "Lb": 1}
    assert report["corequisites"]["TEST101L"][1] == ["TEST101"]
    assert "TEST101: 2 choices" in render(report, threshold=2)
    assert "at least 3 choices (0)\nnone" in render(report, threshold=3)
    assert "0 courses" in render(diagnose([]))


def test_spring_catalog():
    folder, _ = verify("spring-2027")
    report = diagnose(extract(folder))
    courses = {c["id"]: c for c in report["courses"]}
    assert report["patterns"].total() == 430
    assert sum(len(c["untimed"]) for c in courses.values()) == 52
    assert courses["PHYS162"]["sizes"] == {"L": 3, "PLb": 19, "R": 11}
    assert courses["PHYS162"]["choices"] == 627
    assert report["corequisites"]["BIOL305L"][1] == ["BIOL305"]
