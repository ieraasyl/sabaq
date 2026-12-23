import re
import shutil

import pytest

from catalog.importer import ROOT, clean_instructors, extract, reconcile, rules, verify

TERM = "spring-2027"


@pytest.fixture(scope="module")
def courses():
    folder, _ = verify(TERM)
    return {course["id"]: course for course in extract(folder)}


def test_schedule(courses):
    def meetings(code, section):
        return next(s["meetings"] for s in courses[code]["sections"] if s["id"] == section)

    assert len(courses) == 430
    assert sum(len(s["meetings"]) for c in courses.values() for s in c["sections"]) == 1607
    assert [m["a"] for m in meetings("MAE302", "1L") if m["day"] == "M"] == [540, 600]
    assert {m["day"] for m in meetings("ANT110", "1L")} == {"T", "R"}
    assert courses["ANT214"]["code"] == "ANT 214/SOC 214"


def test_requirements(courses):
    rule = courses["BBA314"]["rules"][0]
    assert rule["page"] == 1
    assert re.search(r"FIN 201.*\(D and above\) AND ACCT 201.*\(C- and above\)", rule["fields"][0])
    assert "3 year UG GSB Business Administration" in rule["fields"][3]
    ant = courses["ANT110"]["rules"][0]
    assert ant["page"] == 17
    assert "Undeclared SSH" in ant["fields"][3]
    assert "2 year UG GSB" in ant["fields"][4]
    assert ant["fields"][5:] == ["SCAI, SSH, SoE", ""]


@pytest.mark.parametrize("name", ["schedule.xls", "requirements.pdf", "schedule.pdf"])
def test_missing_or_corrupt_report(tmp_path, name):
    folder = tmp_path / "data" / TERM
    shutil.copytree(ROOT / "data" / TERM, folder)
    report = folder / name
    report.unlink()
    with pytest.raises(FileNotFoundError, match=name):
        verify(TERM, tmp_path)
    report.write_bytes(b"invalid")
    with pytest.raises(ValueError, match=name):
        verify(TERM, tmp_path)


def test_orphan_continuations(monkeypatch):
    row = [""] * 15
    row[10] = "10:00 AM-11:00 AM"
    monkeypatch.setattr("catalog.importer.tables", lambda file, width: [(1, row[:width])])
    with pytest.raises(ValueError, match="without a section"):
        extract(ROOT / "data" / TERM)
    with pytest.raises(ValueError, match="Ambiguous continuation"):
        rules(ROOT / "data" / TERM / "requirements.pdf")


@pytest.mark.parametrize("separator", ["<br> ", "<BR>", "<br/>", "<br />"])
def test_instructor_breaks(separator):
    faculty = clean_instructors(f"Surov, Vladimir{separator}Burska, Agata")
    assert faculty == "Surov, Vladimir Burska, Agata"
    row = ["S", "UG", "NUSM103", "1Lb", "Lab", "4", "8", "start", "end", "M", "time", "0", "40"]
    xls = row + [faculty, "Room"]
    reconcile([xls], [row + ["Surov, VladimirBurska, Agata", "Room"]])
    with pytest.raises(ValueError, match="Schedule mismatch"):
        reconcile([xls], [row + ["Surov, Vladimir", "Room"]])


def test_reconcile_instructor_order():
    row = ["SSH", "UG", "SSH111", "1L", "Title", "3", "6", "start", "end", "MWF", "time", "0", "350"]
    xls = row + ["Neafie, Jessica", "Room"]
    reconcile([xls], [row + ["Jessica Neafie", "Room"]])
    with pytest.raises(ValueError, match="Schedule mismatch"):
        reconcile([xls], [row + ["Jennifer Neafie", "Room"]])


def test_reconcile_counts_and_complete_rows():
    row = ["S", "UG", "A", "1L", "Title", "3", "6", "start", "end", "M", "time", "0", "2", "A", "B"]
    changed_enrollment = row[:11] + ["1"] + row[12:]
    reconcile([row], [changed_enrollment])
    with pytest.raises(ValueError, match="Duplicate meeting"):
        reconcile([row, changed_enrollment], [row, changed_enrollment])
    other = row[:-2] + ["C", "D"]
    reconcile([row, other], [other, row])
    with pytest.raises(ValueError):
        reconcile([row, row], [row])
    with pytest.raises(ValueError):
        reconcile([row, other], [row[:-1] + ["D"], other[:-1] + ["B"]])
