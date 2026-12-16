"""Report catalog facts that affect schedule generation, without writing to D1."""

import argparse
import re
import sys
from collections import Counter, defaultdict
from contextlib import redirect_stdout
from datetime import date, timedelta
from itertools import combinations, product
from math import prod

from .importer import extract, key, verify

DAYS = "MTWRFSU"


def timed(meeting):
    return bool(meeting["day"]) and None not in (
        meeting["a"],
        meeting["b"],
        meeting["start"],
        meeting["end"],
    )


def overlap(x, y):
    # Keep aligned with overlap() in packages/shared/meetings.ts, including the shared date check.
    if not timed(x) or not timed(y) or x["day"] != y["day"]:
        return False
    if x["a"] >= y["b"] or y["a"] >= x["b"]:
        return False
    start = date.fromisoformat(max(x["start"], y["start"]))
    start += timedelta(days=(DAYS.index(x["day"]) - start.weekday()) % 7)
    return start.isoformat() <= min(x["end"], y["end"])


def clash(x, y):
    return any(overlap(a, b) for a in x["meetings"] for b in y["meetings"])


def signature(section):
    """Return the occupied times, ignoring instructor and room. Untimed sections return an empty set."""
    return frozenset(
        (m["day"], m["a"], m["b"], m["start"], m["end"]) for m in section["meetings"] if timed(m)
    )


def components(course):
    groups = defaultdict(list)
    for section in sorted(course["sections"], key=lambda s: s["id"]):
        groups[section["component"]].append(section)
    return dict(sorted(groups.items()))


def seats(sections):
    """Sum section capacities, or return None when any capacity is missing."""
    values = [max((m["capacity"] or 0 for m in s["meetings"]), default=0) for s in sections]
    return int(sum(values)) if values and all(values) else None


def inspect(course):
    groups = components(course)
    identical, all_untimed = {}, []
    for component, sections in groups.items():
        times = defaultdict(list)
        for section in sections:
            times[signature(section)].append(section["id"])
        shared = sorted(ids for time, ids in times.items() if time and len(ids) > 1)
        if shared:
            identical[component] = shared
        if not any(times):
            all_untimed.append(component)
    # Pairs from different components. Alternatives within a component are never taken together.
    clashes = {
        (x["id"], y["id"])
        for a, b in combinations(groups.values(), 2)
        for x, y in product(a, b)
        if clash(x, y)
    }
    if clashes:
        feasible = sum(
            not any((x["id"], y["id"]) in clashes for x, y in combinations(choice, 2))
            for choice in product(*groups.values())
        )
    else:
        feasible = prod(map(len, groups.values()))
    return {
        "id": course["id"],
        "pattern": " + ".join(groups),
        "sizes": {name: len(sections) for name, sections in groups.items()},
        "seats": {name: seats(sections) for name, sections in groups.items()},
        "identical": identical,
        "all_untimed": all_untimed,
        "untimed": [
            s["id"] for part in groups.values() for s in part if not any(map(timed, s["meetings"]))
        ],
        "partly_untimed": [
            s["id"]
            for part in groups.values()
            for s in part
            if any(map(timed, s["meetings"])) and not all(map(timed, s["meetings"]))
        ],
        "self_overlaps": [
            s["id"]
            for part in groups.values()
            for s in part
            if any(overlap(x, y) for x, y in combinations(s["meetings"], 2))
        ],
        "clashes": sorted(clashes),
        "choices": prod(map(len, groups.values())),
        "distinct": prod(len({signature(s) for s in part}) for part in groups.values()),
        "feasible": feasible,
    }


def corequisites(catalog):
    """Map courses to corequisite text and the mentioned courses that are offered this term."""
    offered = {key(alias): c["id"] for c in catalog for alias in c["code"].split("/")}
    result = {}
    for course in catalog:
        text = "; ".join(rule["fields"][1] for rule in course["rules"] if rule["fields"][1])
        if text:
            codes = map(key, re.findall(r"\b[A-Z]{2,5} ?\d{3}[A-Z]?\b", text))
            result[course["id"]] = (text, sorted({offered[c] for c in codes if c in offered}))
    return dict(sorted(result.items()))


def diagnose(catalog):
    courses = sorted(map(inspect, catalog), key=lambda c: c["id"])
    return {
        "patterns": Counter(c["pattern"] for c in courses),
        "courses": courses,
        "corequisites": corequisites(catalog),
    }


def balance(course):
    """Compare seat totals between components. This is a hint about linking, not a registrar rule."""
    values = set(course["seats"].values())
    if None in values:
        return "unknown"
    return "equal" if len(values) == 1 else "different"


def render(report, threshold=20):
    courses = report["courses"]
    lines = []

    def section(title, rows):
        rows = list(rows)
        lines.extend(["", f"## {title} ({len(rows)})", *(rows or ["none"])])

    def pairs(values):
        return ", ".join(f"{k}={'?' if v is None else v}" for k, v in values.items())

    lines.append(f"# Scheduling diagnostics: {len(courses)} courses")
    section(
        "Component patterns",
        (
            f"{n:4} {p}"
            for p, n in sorted(report["patterns"].items(), key=lambda item: (-item[1], item[0]))
        ),
    )
    section(
        "Courses with identical meeting times across choices",
        (
            f"{c['id']}: "
            + "; ".join(
                f"{k} " + ", ".join("/".join(ids) for ids in v) for k, v in c["identical"].items()
            )
            for c in courses
            if c["identical"]
        ),
    )
    section(
        "Courses with untimed sections",
        (
            f"{c['id']}: {', '.join(c['untimed'])}"
            + (f" [every {', '.join(c['all_untimed'])} choice]" if c["all_untimed"] else "")
            for c in courses
            if c["untimed"]
        ),
    )
    section(
        "Courses with partly untimed sections",
        (f"{c['id']}: {', '.join(c['partly_untimed'])}" for c in courses if c["partly_untimed"]),
    )
    section(
        "Courses with overlaps inside one section",
        (f"{c['id']}: {', '.join(c['self_overlaps'])}" for c in courses if c["self_overlaps"]),
    )
    section(
        "Courses with overlaps between components",
        (
            f"{c['id']}: {c['feasible']}/{c['choices']} combinations fit; "
            + ", ".join("/".join(pair) for pair in c["clashes"])
            for c in courses
            if c["clashes"]
        ),
    )
    section(
        f"Courses with at least {threshold} choices",
        (
            f"{c['id']}: {c['choices']} choices, {c['distinct']} distinct by time, "
            f"{c['feasible']} without overlaps; {pairs(c['sizes'])}"
            for c in sorted(courses, key=lambda c: (-c["choices"], c["id"]))
            if c["choices"] >= threshold
        ),
    )
    multiple = [c for c in courses if len(c["sizes"]) > 1]
    counts = Counter(map(balance, multiple))
    lines += [
        "",
        "# Component evidence",
        "The reports have no field for linked or optional sections. Seat totals are only a hint.",
        f"Seat totals across {len(multiple)} multi-component courses: "
        + ", ".join(f"{counts[k]} {k}" for k in ("equal", "different", "unknown")),
    ]
    section(
        "Multi-component courses without equal seat totals",
        (f"{c['id']}: {pairs(c['seats'])}" for c in multiple if balance(c) != "equal"),
    )
    section(
        "Courses with corequisites",
        (
            f"{id}: {text} [offered: {', '.join(offered) or 'none'}]"
            for id, (text, offered) in report["corequisites"].items()
        ),
    )
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("term")
    parser.add_argument("--threshold", type=int, default=20, help="minimum choices to list a course")
    args = parser.parse_args()
    folder, _ = verify(args.term)
    with redirect_stdout(sys.stderr):
        catalog = extract(folder)
    print(render(diagnose(catalog), args.threshold))
