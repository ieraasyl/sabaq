"""Build read-only course history from NU undergraduate schedules and requirements."""

import argparse
import json
import re
import subprocess
import time
from collections import defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TypedDict

from catalog.importer import (
    ROOT,
    Requirement,
    key,
    requirement_rows,
    schedule_courses,
    schedule_rows,
    verify,
)
from catalog.registrar import fetch_report, timestamp

ACTIVE = "spring-2027"
ACTIVE_ID = 826
# NU course requirements, undergraduate. Newest first.
TERMS = {
    825: "Fall 2026",
    824: "Summer 2026",
    823: "Spring 2026",
    822: "Fall 2025",
    805: "Summer 2025",
    804: "Spring 2025",
    803: "Fall 2024",
    802: "Summer 2024",
    763: "Spring 2024",
}


def aliases(code: str) -> set[str]:
    # NUR 212/L is a single course. Only a second department starts a cross-listing.
    return set(re.split(r"/(?=[A-Z]{2,})", key(code)))


class Listing(TypedDict):
    code: str
    title: str
    fields: list[str]
    us: float
    credits: float


class HistoryTerm(TypedDict):
    term: str
    id: int
    courses: list[Listing]


def latest(rows: list[tuple[str, str, Requirement]], seen: set[str]) -> list[Listing]:
    # Resolve duplicates within a term before falling back to any older report.
    variants: defaultdict[str, set[tuple]] = defaultdict(set)
    for code, title, rule in rows:
        if not code or not title:
            raise ValueError("Missing course code or title")
        for alias in aliases(code):
            variants[alias].add((rule["metadata"], *rule["fields"]))

    courses: list[Listing] = []
    # Prefer the full cross-listing when two entries say the same thing.
    for code, title, rule in sorted(rows, key=lambda row: -len(aliases(row[0]))):
        codes = aliases(code)
        skip = bool(codes & seen) or any(len(variants[c]) != 1 for c in codes)
        # An empty, changed or ambiguous prerequisite supersedes previous terms too.
        seen.update(codes)
        if not skip:
            _, us, credits = rule["metadata"]
            courses.append(
                {"code": code, "title": title, "fields": rule["fields"], "us": us, "credits": credits}
            )
    return sorted(courses, key=lambda course: course["code"])


def scheduled(path: Path, rows: list[tuple[str, str, Requirement]]):
    courses = schedule_courses(schedule_rows(path))
    if not courses:
        raise ValueError(f"Empty schedule in {path}")
    known = {(alias, key(title)) for code, title, _ in rows for alias in aliases(code)}
    # A registrar workbook can put lectures under the full cross-listing and seminars
    # under just one alias (WCS 210/ASC 200 in Fall 2026).
    combined = []
    owners = {}
    for course in sorted(courses, key=lambda c: -len(aliases(c["code"]))):
        code, title = course["code"], course["title"]
        keys = {(alias, key(title)) for alias in aliases(code)}
        if not keys & known:
            raise ValueError(f"Unmatched scheduled course in {path}: {code} {title}")
        owner = next((owners[k] for k in keys if k in owners), None)
        if owner is None:
            combined.append(course)
            for k in keys:
                owners[k] = course
            continue
        if (
            any(owners.get(k) is not owner for k in keys)
            or owner["credits"] != course["credits"]
            or owner["us"] != course["us"]
            or {s["id"] for s in owner["sections"]} & {s["id"] for s in course["sections"]}
        ):
            raise ValueError(f"Ambiguous cross-listing in {path}: {code} {title}")
        owner["sections"].extend(course["sections"])
    return sorted(combined, key=lambda course: course["code"])


def generate(reports: Path, download: bool):
    folder, _ = verify(ACTIVE)
    # Live sections supply their own rules. Unscheduled listings still supersede older rules.
    current = schedule_courses(schedule_rows(folder / "schedule.xls"))
    seen = {alias for course in current for alias in aliases(course["code"])}
    unscheduled = latest(requirement_rows(folder / "requirements.pdf"), seen)
    terms: list[HistoryTerm] = []
    sections = {}
    appearances: defaultdict[tuple[str, str], list[int]] = defaultdict(list)
    for term_id, term in TERMS.items():
        folder = reports / str(term_id)
        if download:
            if terms:
                time.sleep(10)
            folder.mkdir()
            fetch_report(folder, term_id, "requirements.pdf")
            time.sleep(10)
            fetch_report(folder, term_id, "schedule.xls")
        path = folder / "requirements.pdf"
        timestamp(path, term)
        rows = requirement_rows(path)
        if not rows:
            raise ValueError(f"Empty requirements report for {term}")
        schedule = folder / "schedule.xls"
        timestamp(schedule, term)
        sections[term_id] = scheduled(schedule, rows)
        for course in sections[term_id]:
            appearances[course["code"], course["title"]].append(term_id)
        terms.append({"term": term, "id": term_id, "courses": latest(rows, seen)})
    # Omit entries without a section or any published requisite.
    offered = {(alias, key(title)) for code, title in appearances for alias in aliases(code)}
    for group in terms:
        group["courses"] = [
            c
            for c in group["courses"]
            if any(c["fields"][:3])
            or any((alias, key(c["title"])) in offered for alias in aliases(c["code"]))
        ]
    terms.insert(
        0,
        {
            "term": ACTIVE.replace("-", " ").title(),
            "id": ACTIVE_ID,
            "courses": [c for c in unscheduled if any(c["fields"])],
        },
    )
    schedules = [
        {"code": code, "title": title, "terms": ids}
        for (code, title), ids in sorted(appearances.items())
    ]
    return {"forTerm": ACTIVE, "terms": terms, "schedules": schedules}, sections


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--reports", type=Path, help="Read cached <termid>/requirements.pdf and schedule.xls files"
    )
    args = parser.parse_args()
    with TemporaryDirectory() as tmp:
        history, sections = generate(args.reports or Path(tmp), download=args.reports is None)
    output = ROOT / "data" / "prerequisite-history.json"
    output.write_text(json.dumps(history, ensure_ascii=False, indent=2) + "\n")
    subprocess.run(["vp", "fmt", str(output)], cwd=ROOT, check=True)
    folder = ROOT / "data" / "history"
    folder.mkdir(exist_ok=True)
    for term_id, courses in sections.items():
        # One course per line keeps the generated schedules diffable.
        lines = [json.dumps(c, ensure_ascii=False, separators=(",", ":")) for c in courses]
        (folder / f"schedule-{term_id}.json").write_text("[\n" + ",\n".join(lines) + "\n]\n")
