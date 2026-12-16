import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { matchPriority, schools } from "../packages/shared/priorities.ts";
import { schedule } from "../packages/shared/schedule.ts";

// Run against the reconciled catalog, including any changes since the last semester.
const rows = JSON.parse(
  execFileSync(
    "uv",
    [
      "run",
      "--project",
      "apps/catalog",
      "--locked",
      "python",
      "-c",
      `import contextlib, json, sys
from catalog.importer import extract, verify
with contextlib.redirect_stdout(sys.stderr):
    courses = extract(verify(sys.argv[1])[0])
print(json.dumps({c["code"]: c["rules"][0]["fields"][3:] for c in courses}))`,
      schedule.term,
    ],
    { encoding: "utf8" },
  ),
) as Record<string, Array<string>>;

const totals = new Map<string, number>();
let profiles = 0;
const review = new Set<string>();
for (const [school, programs] of Object.entries(schools)) {
  for (const program of programs) {
    for (let year = 1; year <= 7; year++) {
      for (const pending of [false, true, null]) {
        profiles++;
        for (const [code, cells] of Object.entries(rows)) {
          assert.equal(cells.length, 4, code);
          const { label, explanation } = matchPriority(cells, { school, program, year, pending });
          assert.ok(explanation.trim(), code);
          if (!cells.some(Boolean)) {
            assert.equal(label, "Open to all", code);
          }
          if (cells[0].startsWith("Instructor's Permission Required")) {
            assert.equal(label, "Permission required", code);
          }
          if (/^P[1-4]$/.test(label)) {
            assert.ok(cells[Number(label[1]) - 1], code);
          }
          if (label === "Needs review") {
            review.add(code);
          }
          totals.set(label, (totals.get(label) ?? 0) + 1);
        }
      }
    }
  }
}
assert.ok(profiles && Object.keys(rows).length);
process.stdout.write(
  JSON.stringify(
    {
      term: schedule.term,
      courses: Object.keys(rows).length,
      profiles,
      results: Object.fromEntries(totals),
      review: [...review],
    },
    null,
    2,
  ) + "\n",
);
