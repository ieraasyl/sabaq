"""Prepare a verified snapshot without credentials, then compare it with active D1."""

import argparse
import hashlib
import json
import os
import subprocess
import time
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from pathlib import Path
from shutil import rmtree
from tempfile import TemporaryDirectory, mkdtemp
from urllib.error import HTTPError

from .importer import ROOT, canonical, digest, extract, publish, query, quote, verify
from .registrar import download


def retry_delay(error, attempt):
    delay = 30 * 2**attempt
    if isinstance(error, HTTPError):
        if error.code not in (408, 429) and error.code < 500:
            raise error
        value = error.headers.get("Retry-After")
        if value:
            seconds = (
                int(value) if value.isdigit() else parsedate_to_datetime(value).timestamp() - time.time()
            )
            if seconds > 180:
                raise RuntimeError(
                    "Registrar requested a long delay. Wait for the next scheduled run."
                ) from error
            delay = max(delay, seconds)
    return delay


def prepare(root, term, term_id):
    for attempt in range(3):
        try:
            download(root / "data" / term, term_id)
            folder, _ = verify(term, root)
            catalog = extract(folder)
            (root / "catalog.json").write_text(json.dumps(catalog, indent=2))
            manifest_path = folder / "manifest.json"
            manifest = json.loads(manifest_path.read_text())
            manifest["catalogSha256"] = digest(catalog)
            manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
            return catalog
        except (OSError, ValueError) as error:
            if attempt == 2:
                raise
            print(f"Retrying complete snapshot after {error}", flush=True)
            time.sleep(retry_delay(error, attempt))


def changes(before, after):
    old, new = canonical(before), canonical(after)
    report = {}
    for label, a, b in [
        ("courses", old, new),
        ("sections", sections(old), sections(new)),
    ]:
        report[label] = {
            "added": sorted(b.keys() - a.keys()),
            "removed": sorted(a.keys() - b.keys()),
            "modified": sorted(k for k in a.keys() & b.keys() if a[k] != b[k]),
        }
    report["rules"] = sorted(k for k in old.keys() & new.keys() if old[k]["rules"] != new[k]["rules"])
    return report


def sections(courses):
    return {
        f"{code} {sid}": section
        for code, course in courses.items()
        for sid, section in course["sections"].items()
    }


def review_reasons(before, after, report):
    reasons = []
    if report["courses"]["removed"]:
        reasons.append("Course removal")
    count = sum(len(c["sections"]) for c in before)
    if len(report["sections"]["removed"]) > count * 0.02:
        reasons.append("Over 2% of sections removed")

    # Enrollment alone can change across the entire catalog during registration.
    def structural(catalog):
        result = sections(canonical(catalog))
        for section in result.values():
            section["meetings"] = sorted(
                json.dumps({k: v for k, v in m.items() if k != "enrolled"}, sort_keys=True)
                for m in section["meetings"]
            )
        return result

    old, new = structural(before), structural(after)
    if sum(old.get(k) != new.get(k) for k in old.keys() | new.keys()) > count * 0.1:
        reasons.append("Over 10% of sections changed beyond enrollment")
    if len(report["rules"]) > len(before) * 0.1:
        reasons.append("Over 10% of course rules changed")
    return reasons


def active(term, remote):
    rows = query(
        remote,
        f"""SELECT version,stamp,checked,details,rules FROM terms
        JOIN courses USING(term,version) WHERE term={quote(term)}""",
    )
    if not rows:
        raise RuntimeError("Seed the term from a reviewed snapshot before syncing")
    return rows[0], [dict(json.loads(r["details"]), rules=json.loads(r["rules"])) for r in rows]


def approval_key(previous, candidate):
    return hashlib.sha256(f"{previous}:{candidate}".encode()).hexdigest()


def release(root, term, remote, approval=""):
    folder, stamp = verify(term, root)
    candidate = json.loads((root / "catalog.json").read_text())
    candidate_version = digest(candidate)
    if candidate_version != json.loads((folder / "manifest.json").read_text())["catalogSha256"]:
        raise ValueError("Prepared catalog checksum mismatch")
    state, before = active(term, remote)
    version = state["version"]
    now = datetime.now(UTC)
    source = datetime.fromisoformat(stamp)
    if not -300 <= (now - source).total_seconds() <= 3600:
        raise ValueError("Registrar snapshot outside the one-hour publication window")
    if source < datetime.fromisoformat(state["stamp"]):
        raise ValueError("Source predates active catalog")
    checked = now.isoformat(timespec="seconds")
    key = approval_key(version, candidate_version)
    if approval and approval != key:
        raise ValueError("Reviewed versions no longer match. Run a new unapproved sync.")
    if digest(before) == candidate_version:
        result = query(
            remote,
            f"""UPDATE terms SET checked={quote(checked)}
            WHERE term={quote(term)} AND version={quote(version)} RETURNING checked""",
        )
        if result != [{"checked": checked}]:
            raise RuntimeError("Active version changed during sync")
        print("No content changes. Verified at", checked)
        return
    if "GITHUB_OUTPUT" in os.environ:
        with open(os.environ["GITHUB_OUTPUT"], "a") as out:
            print("changed=true", file=out)
    report = changes(before, candidate)
    reasons = review_reasons(before, candidate, report)
    report.update(previous=version, candidate=candidate_version, review=reasons)
    (root / "previous.json").write_text(json.dumps(before, indent=2))
    (root / "changes.json").write_text(json.dumps(report, indent=2))
    summary = ["## Registrar changes"]
    for group in ("courses", "sections"):
        for kind, ids in report[group].items():
            summary.append(f"- {group.title()} {kind}: {len(ids)}")
    summary.append(f"- Rules changed: {len(report['rules'])}")
    summary.extend(f"- Review required: {reason}" for reason in reasons)
    if reasons:
        summary.append("Approved for this exact change." if approval else f"Review key `{key}`")
    print("\n".join(summary))
    if "GITHUB_STEP_SUMMARY" in os.environ:
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
            print(*summary, sep="\n", file=out)
    if reasons and not approval:
        raise RuntimeError("Review the archived changes and dispatch with the review key to approve")
    publish(term, stamp, candidate, remote, checked, version)


def sync_local():
    output = subprocess.check_output(["vpx", "./scripts/sync-schedule.ts"], cwd=ROOT, text=True)
    schedule = dict(line.split("=", 1) for line in output.splitlines())
    term = schedule["TERM_SLUG"]
    verify(term)
    directory = Path(mkdtemp(prefix="sabaq-"))
    snapshot = directory / "snapshot"
    try:
        snapshot.mkdir()
        prepare(snapshot, term, int(schedule["REGISTRAR_ID"]))
        release(snapshot, term, remote=False)
    except Exception as error:
        error.add_note(f"Local sync failed. Inspect the files in {directory}")
        raise
    rmtree(directory)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("term", nargs="?")
    parser.add_argument("--term-id", type=int)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--local", action="store_true", help="Sync the scheduled term to local D1")
    mode.add_argument("--prepare", type=Path)
    mode.add_argument("--release", type=Path)
    parser.add_argument("--approval", default="")
    parser.add_argument("--production", action="store_true")
    args = parser.parse_args()
    if args.production and not args.release:
        parser.error("--production requires --release")
    if args.local:
        if args.term or args.term_id is not None or args.approval:
            parser.error("--local uses the shared schedule. Use --release for reviewed changes.")
        sync_local()
        return
    if not args.term:
        parser.error("term is required unless using --local")
    baseline_folder, _ = verify(args.term)
    if args.release:
        release(args.release, args.term, args.production, args.approval)
        return
    if not args.term_id:
        parser.error("--term-id is required to download reports")
    if args.prepare:
        args.prepare.mkdir(parents=True, exist_ok=False)
        prepare(args.prepare, args.term, args.term_id)
        return
    with TemporaryDirectory() as tmp:
        candidate = prepare(Path(tmp), args.term, args.term_id)
        baseline = extract(baseline_folder)
        print(json.dumps(changes(baseline, candidate), indent=2))


if __name__ == "__main__":
    main()
