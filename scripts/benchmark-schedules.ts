import { execFileSync } from "node:child_process";
import { solve } from "../packages/shared/scheduling.ts";
import type { Course } from "../packages/shared/index.ts";
import { schedule } from "../packages/shared/schedule.ts";

const catalog = JSON.parse(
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
for c in courses:
    c.pop("rules", None)
print(json.dumps(courses))`,
      schedule.term,
    ],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
) as Array<Course>;

for (const ids of [
  ["CEE301"],
  ["MATH162", "PHYS162"],
  ["MATH162", "PHYS162", "HST100", "WCS210"],
  ["HST100", "WCS210", "BUS101"],
]) {
  const courses = ids.map((id) => ({ id, sections: [] }));
  const plan = { term: schedule.term, courses };
  const selected = catalog.filter((c) => ids.includes(c.id));
  if (selected.length !== ids.length) {
    throw new Error("Benchmark course missing from " + ids.join(", "));
  }
  const start = performance.now();
  const result = solve({ plan, catalog: selected });
  const ms = (performance.now() - start).toFixed(1);
  process.stdout.write(
    `${ids.join(", ")}: ${ms} ms, ${result.count}${result.exhaustive ? "" : "+"} combinations, ${result.results.length} retained\n`,
  );
}
