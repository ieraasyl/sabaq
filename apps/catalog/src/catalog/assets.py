"""Build only the public catalog and live status files from the active D1 versions."""

import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from .importer import ROOT, digest, query, quote


def encode(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


def legacy_digest(courses):
    # Versions imported before enrollment was split out hashed the original meeting counts.
    data = {}
    for course in courses:
        sections = {}
        for s in course["sections"]:
            meetings = sorted(s["meetings"], key=lambda m: json.dumps(m, sort_keys=True))
            sections[s["id"]] = dict(s, meetings=meetings)
        data[course["id"]] = dict(course, sections=sections)
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def export(destination: Path, remote: bool):
    terms = query(
        remote,
        """SELECT term,version,stamp,checked,enrollment,
        (SELECT max(published) FROM changes WHERE changes.term=terms.term) AS changed
        FROM terms ORDER BY term""",
    )
    if not terms:
        raise ValueError("No active catalog")
    files = {}

    for info in terms:
        term, version = info["term"], info["version"]
        if not re.fullmatch("[a-z0-9]+(-[a-z0-9]+)*", term):
            raise ValueError("Invalid term")
        rows = query(
            remote,
            f"""SELECT details,rules FROM courses WHERE term={quote(term)}
            AND version={quote(version)} ORDER BY id""",
        )
        courses = [dict(json.loads(r["details"]), rules=json.loads(r["rules"])) for r in rows]
        if not courses or (digest(courses) != version and legacy_digest(courses) != version):
            raise ValueError(f"Incomplete catalog for {term}")

        # A verified check may update enrollment without changing the structural version.
        counts = json.loads(info["enrollment"]) if info["enrollment"] is not None else {}
        for course in courses:
            for section in course["sections"]:
                for meeting in section["meetings"]:
                    previous = meeting.get("enrolled")
                    meeting["enrolled"] = None
                    if previous is not None and info["enrollment"] is None:
                        counts[f"{course['id']}/{section['id']}"] = int(previous)
        body = encode(courses)
        key = hashlib.sha256(body).hexdigest()
        files[f"objects/{key}.json"] = body
        status = dict(info, enrollment=counts, asset=key)
        files[f"v1/{term}.json"] = encode(status)
        print(term, version, len(courses), "courses,", len(body), "bytes")
    # Match only files in this release. A missing object during rollout must never
    # receive immutable caching, or a browser could cache the 404 for a year.
    headers = "/*\n  Access-Control-Allow-Origin: *\n  X-Content-Type-Options: nosniff\n"
    for name in files:
        if name.startswith("objects/"):
            headers += f"/{name}\n  Cache-Control: public, max-age=31536000, immutable\n"
    files["_headers"] = headers.encode()
    # Local builds may keep previously generated objects. Uploads always start empty.
    for path in destination.rglob("*"):
        relative = path.relative_to(destination).as_posix()
        if path.is_symlink() or (
            path.is_file()
            and relative not in files
            and not re.fullmatch(r"objects/[a-f0-9]{64}\.json", relative)
        ):
            raise ValueError(f"Build into a clean directory: unexpected {path}")
    for name, body in files.items():
        path = destination / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(body)


def deploy(dry_run: bool):
    # Always rebuild from the target database. Never publish the developer's local dist.
    with TemporaryDirectory() as folder:
        export(Path(folder), remote=not dry_run)
        args = [
            "node_modules/.bin/wrangler",
            "deploy",
            "--config",
            "wrangler.catalog.jsonc",
            "--assets",
            folder,
        ]
        if dry_run:
            args.append("--dry-run")
        subprocess.run(args, cwd=ROOT / "apps/api", check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--deploy", action="store_true", help="Publish from production D1")
    mode.add_argument("--dry-run", action="store_true", help="Verify the upload against local D1")
    mode.add_argument("--out", type=Path, default=ROOT / "apps/catalog/dist")
    args = parser.parse_args()
    if args.deploy or args.dry_run:
        deploy(args.dry_run)
    else:
        export(args.out, False)
