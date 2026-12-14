"""Run against a local development Worker. Never writes to remote D1."""
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from urllib.request import Request, urlopen

from catalog import ROOT, verify, extract, publish

TERM = "spring-2027"
BASE = "http://localhost:8787/api/"


def api(path, payload=None):
    data = json.dumps(payload).encode() if payload else None
    with urlopen(Request(BASE + path, data=data, headers={"Content-Type": "application/json"})) as response:
        return json.load(response)


class ImportTests(unittest.TestCase):
    def test_import(self):
        folder, stamp = verify(TERM)
        catalog = extract(folder)
        courses = {c["id"]: c for c in catalog}
        def meetings(code, section):
            return next(s["meetings"] for s in courses[code]["sections"] if s["id"] == section)
        self.assertEqual([m["a"] for m in meetings("MAE302", "1L") if m["day"] == "M"], [540, 600])
        self.assertEqual({m["day"] for m in meetings("ANT110", "1L")}, {"T", "R"})
        self.assertEqual(courses["ANT214"]["code"], "ANT 214/SOC 214")
        rule = courses["BBA314"]["rules"][0]
        self.assertEqual(rule["page"], 1)
        self.assertRegex(rule["fields"][0], r"FIN 201.*\(D and above\) AND ACCT 201.*\(C- and above\)")
        self.assertIn("3 year UG GSB Business Administration", rule["fields"][3])
        ant = courses["ANT110"]["rules"][0]
        self.assertEqual(ant["page"], 17)
        self.assertIn("Undeclared SSH", ant["fields"][3])
        self.assertIn("2 year UG GSB", ant["fields"][4])
        self.assertEqual(ant["fields"][5:], ["SCAI, SSH, SoE", ""])
        publish(TERM, stamp, catalog, False)
        path = "catalog/" + TERM
        before = api(path)
        self.assertEqual(len(before), 430)
        self.assertEqual(api("rules/" + TERM + "/BBA314"), [rule])
        plan = {"term": TERM, "courses": [{"id": "CSCI152", "sections": ["1L", "10Lb"]}, {"id":"ANT110","sections":[]}]}
        token = api("plans", plan)["url"].split("/")[-1]
        publish(TERM, stamp, catalog, False)
        self.assertEqual(api(path), before)
        self.assertEqual(api("plans/" + token), plan)
        with tempfile.TemporaryDirectory() as tmp:
            copy = Path(tmp) / "data" / TERM
            shutil.copytree(folder, copy)
            for name in ("schedule.xls", "requirements.pdf", "schedule.pdf"):
                file = copy / name
                original = file.read_bytes()
                file.unlink()
                for error in (FileNotFoundError, ValueError):
                    with self.assertRaisesRegex(error, name):
                        source, timestamp = verify(TERM, Path(tmp))
                        publish(TERM, timestamp, extract(source), False)
                    self.assertEqual(api(path), before)
                    file.write_bytes(b"invalid")
                file.write_bytes(original)


if __name__ == "__main__":
    unittest.main()
