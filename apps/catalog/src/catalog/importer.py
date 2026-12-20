import hashlib
import json
import re
import subprocess
import sys
import tempfile
from collections import Counter, defaultdict
from datetime import UTC, datetime
from pathlib import Path
from typing import NotRequired, TypedDict

import pdfplumber
import xlrd

ROOT = Path(__file__).resolve().parents[4]


def verify(term, root=ROOT):
    if not re.fullmatch("[a-z0-9]+(-[a-z0-9]+)*", term):
        raise ValueError("Invalid term")
    folder = root / "data" / term
    manifest = json.loads((folder / "manifest.json").read_text())
    if manifest["term"] != term:
        raise ValueError("Incorrect manifest term")
    for name in ["schedule.xls", "schedule.pdf", "requirements.pdf"]:
        if hashlib.sha256((folder / name).read_bytes()).hexdigest() != manifest["files"][name]["sha256"]:
            raise ValueError(f"{name} checksum mismatch")
    return folder, manifest["files"]["schedule.xls"]["timestamp"]


def clean(value: object) -> str:
    return " ".join(str(value if value is not None else "").split())


def clean_instructors(value: str) -> str:
    return clean(re.sub(r"<br\s*/?>", " ", value, flags=re.IGNORECASE))


def tables(file, width):
    with pdfplumber.open(file) as pdf:
        for page in pdf.pages:
            for table in page.extract_tables():
                for row in table:
                    if len(row) != width:
                        raise ValueError(f"Malformed {file.name} p.{page.page_number} {row}")
                    yield page.page_number, list(map(clean, row))
            page.close()


def key(code):
    return "".join(code.upper().split())


class Requirement(TypedDict):
    metadata: NotRequired[tuple[str, float, float]]
    page: int
    endPage: NotRequired[int]
    context: str
    fields: list[str]


def requirement_rows(file: Path) -> list[tuple[str, str, Requirement]]:
    rows: list[tuple[str, str, Requirement]] = []
    last: Requirement | None = None
    school = heading = ""
    for page, row in tables(file, 12):
        if row[0] == "#":
            continue
        if row[0].isdigit():
            last = {
                "metadata": (key(row[2]), float(row[3]), float(row[4])),
                "page": page,
                "context": f"{school} / {heading}",
                "fields": row[5:],
            }
            rows.append((row[1], row[2], last))
        elif not row[0]:
            if last is None or any(row[1:5]):
                raise ValueError(f"Ambiguous continuation p.{page}")
            last["fields"] = [clean(a + " " + b) for a, b in zip(last["fields"], row[5:])]
            last["endPage"] = page
        elif re.fullmatch("[A-Za-z]{2,5}", row[0]) and row[0] != "Law":
            last = None
            school, heading = row[0], ""
        else:
            last = None
            heading = row[0]
    return rows


def rules(file: Path) -> dict[str, list[Requirement]]:
    groups: defaultdict[str, list[Requirement]] = defaultdict(list)
    for code, _, rule in requirement_rows(file):
        groups[key(code)].append(rule)
    return groups


def expand(row):
    for day in key(row[9]) or [""]:
        if day and day not in "MTWRFSU":
            raise ValueError(f"Malformed weekday {row}")
        yield (key(row[2]), row[3], day, key(row[10]))


def minutes(time):
    dt = datetime.strptime(time, "%I:%M %p")
    return dt.hour * 60 + dt.minute


def date(s):
    return datetime.strptime(s, "%d-%b-%y").date().isoformat() if s else None


def records(rows):
    # Compare whole meetings, including multiplicity and continuation fields.
    for row in rows:
        fields = tuple(
            float(row[i]) if i in (5, 6, 11, 12) and row[i] else key(row[i])
            for i in (0, 4, 5, 6, 7, 8, 11, 12, 13, 14)
        )
        for meeting in expand(row):
            yield meeting + fields


class ScheduleMismatch(ValueError):
    def __init__(self, left, right):
        xls, pdf = left - right, right - left
        super().__init__(f"Schedule mismatch: {xls.total()} XLS only, {pdf.total()} PDF only")
        fields = (
            "time",
            "school",
            "title",
            "us",
            "ects",
            "start",
            "end",
            "enrollment",
            "capacity",
            "instructor",
            "room",
        )
        groups = {}
        for source, unmatched in (("xls", xls), ("pdf", pdf)):
            for record in unmatched.elements():
                code, section, day = record[:3]
                group = groups.setdefault(
                    (code, section, day),
                    {"course": code, "section": section, "day": day, "xls": [], "pdf": []},
                )
                group[source].append(dict(zip(fields, record[3:], strict=True)))
        for group in groups.values():
            # Pair only unambiguous meetings. Preserve all other rows with their multiplicity.
            if len(group["xls"]) == len(group["pdf"]) == 1:
                group["differentFields"] = [
                    field for field in fields if group["xls"][0][field] != group["pdf"][0][field]
                ]
        self.report = {"xlsOnly": xls.total(), "pdfOnly": pdf.total(), "meetings": list(groups.values())}


def reconcile(rows, pdf):
    left, right = Counter(records(rows)), Counter(records(pdf))
    if not left or left != right:
        raise ScheduleMismatch(left, right)
    if any(count > 1 for count in left.values()):
        raise ValueError("Duplicate meeting in registrar data")


def schedule_rows(path: Path):
    sheet = xlrd.open_workbook(str(path), ignore_workbook_corruption=True).sheet_by_index(0)
    rows = [
        list(map(clean, sheet.row_values(i)))
        for i in range(3, sheet.nrows)
        if sheet.cell_value(i, 1) == "UG"
    ]
    for row in rows:
        row[13] = clean_instructors(row[13])
    return rows


def schedule_courses(rows):
    catalog = {}
    for row in rows:
        code, section, title, us, ects, start, end, days, time, enr, cap, faculty, room = row[2:]
        id = key(code).split("/")[0]
        course = catalog.setdefault(
            id,
            {
                "id": id,
                "code": code,
                "title": title,
                "us": float(us),
                "credits": float(ects),
                "sections": {},
            },
        )
        if (
            not code
            or not section
            or not title
            or (course["code"], course["title"], course["us"], course["credits"])
            != (code, title, float(us), float(ects))
        ):
            raise ValueError(f"Ambiguous course {code}")
        part = course["sections"].setdefault(
            section, {"id": section, "component": re.sub("^\\d+", "", section), "meetings": []}
        )
        online = time == "Online/Distant"
        if not start or not end or (not online and (not days or "-" not in time)):
            raise ValueError(f"Incomplete meeting for {code} {section}")
        a, b = map(minutes, time.split("-")) if "-" in time else (None, None)
        if (start and end and date(start) > date(end)) or (a is not None and a >= b):
            raise ValueError(f"Malformed range {row}")
        for k in expand(row):
            part["meetings"].append(
                {
                    "day": k[2],
                    "start": date(start),
                    "end": date(end),
                    "a": a,
                    "b": b,
                    "online": online,
                    "faculty": faculty,
                    "room": room,
                    "enrolled": float(enr) if enr else None,
                    "capacity": float(cap) if cap else None,
                }
            )
    for course in catalog.values():
        course["sections"] = list(course["sections"].values())
    return list(catalog.values())


def extract(folder):
    rows = schedule_rows(folder / "schedule.xls")
    pdf = []
    previous = None
    carried = 0
    for page, r in tables(folder / "schedule.pdf", 15):
        if r[1] == "Level":
            continue
        if not any(r[:9]) and r[10]:
            if previous is None:
                raise ValueError(f"Schedule continuation without a section on page {page}")
            r = previous[:9] + r[9:11] + previous[11:]
            if r[1] == "UG":
                carried += len(list(expand(r)))
        else:
            previous = r
        if r[1] == "UG":
            pdf.append(r)
    print("PDF continuations", carried)
    reconcile(rows, pdf)
    refs = rules(folder / "requirements.pdf")
    catalog = schedule_courses(rows)
    print(
        "Rows, labels, blank days, rule rows",
        len(rows),
        len(catalog),
        sum(not r[9] for r in rows),
        sum(map(len, refs.values())),
    )
    for course in catalog:
        matches = refs.pop(key(course["code"]), [])
        if len(matches) != 1:
            raise ValueError(f"Expected exactly one requirements record for {course['code']}")
        if matches[0].pop("metadata") != (key(course["title"]), course["us"], course["credits"]):
            raise ValueError(f"Requirements title or credit mismatch for {course['code']}")
        course["rules"] = matches
    print("Reference only", {k: [r["page"] for r in v] for k, v in refs.items()})
    return catalog


def canonical(catalog):
    """Normalize a catalog for comparison. Enrollment changes hourly and is stored on its own."""

    def ordered(section):
        meetings = [{k: v for k, v in m.items() if k != "enrolled"} for m in section["meetings"]]
        return dict(section, meetings=sorted(meetings, key=lambda m: json.dumps(m, sort_keys=True)))

    return {c["id"]: dict(c, sections={s["id"]: ordered(s) for s in c["sections"]}) for c in catalog}


def digest(catalog):
    return hashlib.sha256(json.dumps(canonical(catalog), sort_keys=True).encode()).hexdigest()


def enrollment(catalog):
    """Map COURSE/SECTION to the number of enrolled students."""
    counts = {}
    for course in catalog:
        for section in course["sections"]:
            values = [m["enrolled"] for m in section["meetings"] if m["enrolled"] is not None]
            if values:
                counts[f"{course['id']}/{section['id']}"] = int(max(values))
    return json.dumps(counts, separators=(",", ":"))


def instructor_key(faculty):
    # The registrar alternates between "Family, Given" and "Given Family".
    parts = faculty.split(",")
    if len(parts) == 2 and all(part.strip() for part in parts):
        faculty = " ".join(reversed(parts))
    return " ".join(faculty.split())


def visible(section):
    """Drop details that change without affecting students, and the order of meetings."""
    meetings = [
        {k: v for k, v in m.items() if k != "enrolled"}
        | {
            "faculty": instructor_key(m.get("faculty", "")),
            "room": re.sub(r"\s*-\s*cap:.*$", "", m["room"], flags=re.IGNORECASE),
        }
        for m in section["meetings"]
    ]
    return dict(section, meetings=sorted(json.dumps(m, sort_keys=True) for m in meetings))


def side(course, other):
    """Describe one course as it compares to the other, keeping only what differs."""
    if course is None:
        return None
    others = {s["id"]: visible(s) for s in other["sections"]} if other else {}
    result = {k: course[k] for k in ("code", "title", "us", "credits")}
    result["sections"] = [s for s in course["sections"] if visible(s) != others.get(s["id"])]
    if other:
        fields, previous = ([f for r in c["rules"] for f in r["fields"]] for c in (course, other))
        if fields != previous:
            result["rules"] = fields
    return result


def course_changes(before, after):
    """Yield each changed course in the shape of courseChange in packages/shared/changes.ts."""
    old, new = ({c["id"]: c for c in catalog} for catalog in (before, after))
    for id in sorted(old.keys() | new.keys()):
        a, b = old.get(id), new.get(id)
        change = {"before": side(a, b), "after": side(b, a)}
        if change["before"] != change["after"]:
            yield id, change


def quote(value):
    return "NULL" if value is None else "'" + value.replace("'", "''") + "'"


def execute(remote, *args):
    cmd = [
        "node_modules/.bin/wrangler",
        "d1",
        "execute",
        "sabaq-db",
        "--remote" if remote else "--local",
        "--yes",
        *args,
    ]
    return subprocess.check_output(cmd, cwd=ROOT / "apps/api")


def query(remote, sql):
    return json.loads(execute(remote, "--json", "--command", sql))[0]["results"]


def active(term, remote):
    rows = query(
        remote,
        f"""SELECT version,stamp,checked,details,rules FROM terms
        JOIN courses USING(term,version) WHERE term={quote(term)}""",
    )
    catalog = [dict(json.loads(r["details"]), rules=json.loads(r["rules"])) for r in rows]
    return (rows[0] if rows else None), catalog


def publish(term, stamp, catalog, remote, checked=None, baseline=None):
    """Activate a catalog. A baseline of (version, catalog) must still be active."""
    version = digest(catalog)
    stamp = stamp or "Unknown"
    if baseline is None:
        state, before = active(term, remote)
        previous = state and state["version"]
    else:
        previous, before = baseline
    lines = []
    for course in catalog:
        details = course.copy()
        reference = details.pop("rules")
        values = [term, version, course["id"], json.dumps(details), json.dumps(reference)]
        lines.append("INSERT OR IGNORE INTO courses VALUES(" + ",".join(map(quote, values)) + ");")
    # Never activate an incomplete version or overwrite a concurrent sync.
    complete = f"""(SELECT count(*) FROM courses WHERE term={quote(term)} AND version={quote(version)}
        AND json_valid(details) AND json_valid(rules))={len(catalog)}"""
    unchanged = f"EXISTS (SELECT 1 FROM terms WHERE term={quote(term)} AND version={quote(previous)})"
    # Record history while the previous version is still active, so a retry adds nothing.
    changed = list(course_changes(before, catalog)) if previous else []
    published = datetime.now(UTC).isoformat(timespec="microseconds")
    verified = complete
    for id, change in changed:
        values = [term, published, id, version, previous, stamp, json.dumps(change)]
        lines.append(f"""INSERT INTO changes(term,published,course,version,previous,stamp,payload)
            SELECT {",".join(map(quote, values))} WHERE {unchanged} AND {verified};""")
        # Checking completeness scans the catalog. The first row recorded by this publication proves
        # that it passed, so later statements in the same transaction look up that row instead.
        verified = f"""EXISTS (SELECT 1 FROM changes WHERE term={quote(term)}
            AND published={quote(published)} AND course={quote(changed[0][0])} AND version={quote(version)})"""
    # A manual import activates even if another publication won and no history was recorded.
    if changed:
        complete = f"({verified} OR {complete})"
    guard = f"AND {unchanged}" if baseline else ""
    lines.append(f"""INSERT INTO terms(term,version,stamp,checked,enrollment)
        SELECT {quote(term)},{quote(version)},{quote(stamp)},{quote(checked)},{quote(enrollment(catalog))}
        WHERE {complete} {guard}
        ON CONFLICT(term) DO UPDATE SET
          older=CASE WHEN version=excluded.version OR previous=excluded.version THEN older ELSE previous END,
          previous=CASE WHEN version=excluded.version THEN previous ELSE version END,
          version=excluded.version, stamp=excluded.stamp, checked=excluded.checked,
          enrollment=excluded.enrollment;""")
    # Only prune after activation, scoped to the same term and winning version.
    lines.append(f"""DELETE FROM courses WHERE term={quote(term)} AND EXISTS (
        SELECT 1 FROM terms t WHERE t.term=courses.term AND t.version={quote(version)}
        AND courses.version IS NOT t.version AND courses.version IS NOT t.previous
        AND courses.version IS NOT t.older);""")
    with tempfile.NamedTemporaryFile(mode="w", suffix=".sql") as f:
        f.write("\n".join(lines))
        f.flush()
        execute(remote, "--file", f.name)
    if query(remote, f"SELECT version FROM terms WHERE term={quote(term)}") != [{"version": version}]:
        raise RuntimeError("Catalog activation failed")
    print("Published", term, version)


if __name__ == "__main__":
    folder, stamp = verify(sys.argv[-1])
    if "--verify" not in sys.argv:
        publish(folder.name, stamp, extract(folder), "--production" in sys.argv)
