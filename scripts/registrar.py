"""Download one complete NU registrar snapshot into a private staging directory."""

import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from urllib.parse import urlencode
from urllib.request import urlopen
from zoneinfo import ZoneInfo

import pdfplumber
import xlrd

REPORTS = {
    "schedule.xls": {"name": "xls_school_schedule_by_term"},
    "schedule.pdf": {"name": "school_schedule_by_term"},
    "requirements.pdf": {"name": "course_requirements", "academiclevel": 1},
}
ZONE = ZoneInfo("Asia/Almaty")


def timestamp(path, title):
    if path.suffix == ".xls":
        sheet = xlrd.open_workbook(str(path), ignore_workbook_corruption=True).sheet_by_index(0)
        heading, printed = sheet.cell_value(0, 0), sheet.cell_value(1, 0)
    else:
        with pdfplumber.open(path) as pdf:
            heading, printed, *_ = pdf.pages[0].extract_text().splitlines()
            if path.name == "requirements.pdf":
                if printed != f"(Undergraduate), {title}":
                    raise ValueError(f"Unexpected requirements heading {printed}")
                created = pdf.metadata.get("CreationDate")
                if not created:
                    return None
                return datetime.strptime(
                    created.removeprefix("D:").replace("'", ""), "%Y%m%d%H%M%S%z"
                ).isoformat()
    if heading != title:
        raise ValueError(f"Unexpected term {heading}")
    return datetime.strptime(printed, "%Y-%m-%d %H:%M:%S").replace(tzinfo=ZONE).isoformat()


def download(folder, term_id):
    folder.mkdir(parents=True, exist_ok=True)
    title = folder.name.replace("-", " ").title()

    def fetch(name):
        params = urlencode(dict(method="printDocument", termid=term_id, **REPORTS[name]))
        url = "https://registrar.nu.edu.kz/registrar_downloads/json?" + params
        with urlopen(url, timeout=90) as response:
            data = response.read(16 * 1024 * 1024 + 1)
            original = response.headers.get_filename() or name
        magic = b"%PDF-" if name.endswith(".pdf") else bytes.fromhex("d0cf11e0a1b11ae1")
        if len(data) > 16 * 1024 * 1024 or not data.startswith(magic):
            raise ValueError(f"Invalid registrar response for {name}")
        (folder / name).write_bytes(data)
        return name, {"original": original, "url": url, "sha256": hashlib.sha256(data).hexdigest()}

    with ThreadPoolExecutor(max_workers=3) as pool:
        files = dict(pool.map(fetch, REPORTS))
    for name, entry in files.items():
        entry["timestamp"] = timestamp(folder / name, title)
    manifest = {"term": folder.name, "files": files}
    (folder / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
