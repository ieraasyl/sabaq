import fc from "fast-check";
import { expect, test } from "vite-plus/test";
import { overlap } from "./index.ts";
import type { Course, Meeting, Section } from "./index.ts";
import { solve } from "./scheduling.ts";
import type { GenerationRequest, Metrics, Ranking } from "./scheduling.ts";

function meeting(day: string, a: number | null, b: number | null, changes: Partial<Meeting> = {}) {
  return {
    day,
    a,
    b,
    start: "2027-01-11",
    end: "2027-04-23",
    online: false,
    faculty: "",
    room: "",
    capacity: null,
    enrolled: null,
    ...changes,
  };
}
function section(id: string, component: string, ...meetings: Array<Meeting>): Section {
  return { id, component, meetings };
}
function course(id: string, ...sections: Array<Section>): Course {
  return { id, code: id, title: id, credits: 0, us: 0, sections };
}
function request(
  catalog: Array<Course>,
  selected: Record<string, Array<string>> = {},
): GenerationRequest {
  return {
    catalog,
    plan: {
      term: "t",
      courses: catalog.map(({ id }) => ({ id, sections: selected[id] ?? [] })),
    },
  };
}
const picks = (r: ReturnType<typeof solve>) =>
  r.results.map(({ plan }) => plan.courses.flatMap((c) => c.sections.map((s) => c.id + "/" + s)));

const A = course(
  "A",
  section("1L", "L", meeting("M", 540, 600)),
  section("2L", "L", meeting("M", 600, 660)),
  section("1R", "R", meeting("T", 540, 600)),
);
const B = course(
  "B",
  section("1L", "L", meeting("M", 540, 600)),
  section("2L", "L", meeting("W", 840, 900)),
);

test("counts every schedule, including beyond the result limit", () => {
  const full = solve(request([A, B]));
  expect(full).toMatchObject({
    exhaustive: true,
    count: 3,
    counts: { "A/1L": 1, "A/2L": 2, "A/1R": 3, "B/1L": 1, "B/2L": 2 },
  });
  expect(full.reason).toBeUndefined();
  for (const limit of [0, 1, 2]) {
    const limited = solve({ ...request([A, B]), limit });
    expect(limited.results).toEqual(full.results.slice(0, limit));
    expect(limited.counts).toEqual(full.counts);
  }
});

test("a partial search reports lower bounds", () => {
  const partial = solve({ ...request([A, B]), budget: 3 });
  expect(partial).toMatchObject({ exhaustive: false, count: 1 });
  expect(partial.results).toHaveLength(1);
  expect(partial.reason).toBeUndefined();
  expect(solve({ ...request([A, B]), budget: 0 })).toMatchObject({
    exhaustive: false,
    count: 0,
    results: [],
    reason: expect.stringContaining("Search limit"),
  });
});

test("locks, exclusions and blocked times restrict sections", () => {
  const base = request([A, B]);
  expect(picks(solve({ ...base, locked: [{ courseId: "B", sectionId: "1L" }] }))).toEqual([
    ["A/2L", "A/1R", "B/1L"],
  ]);
  expect(solve({ ...base, excluded: [{ courseId: "A", sectionId: "2L" }] }).count).toBe(1);
  // Touching a blocked time is allowed, and an empty range blocks nothing.
  expect(solve({ ...base, blocked: [{ day: "M", start: 500, end: 540 }] }).count).toBe(3);
  expect(solve({ ...base, blocked: [{ day: "M", start: 570, end: 570 }] }).count).toBe(3);
  expect(solve({ ...base, blocked: [{ day: "M", start: 500, end: 541 }] }).count).toBe(1);
});

test("skipped components are omitted along with their selections", () => {
  const result = solve({
    ...request([A, B], { A: ["1L", "1R"] }),
    skipped: [
      { courseId: "A", component: "R" },
      { courseId: "B", component: "L" },
      { courseId: "B", component: "unknown" },
    ],
  });
  expect(result.count).toBe(2);
  expect(result.results[0].plan.courses).toEqual([
    { id: "A", sections: ["1L"] },
    { id: "B", sections: [] },
  ]);
});

test("a skipped component cannot make generation infeasible", () => {
  const clash = course("C", section("1L", "L", meeting("T", 540, 600)));
  expect(solve(request([A, clash])).count).toBe(0);
  expect(
    solve({ ...request([A, clash]), skipped: [{ courseId: "A", component: "R" }] }).count,
  ).toBe(2);
});

test.each<[string, Partial<GenerationRequest>, string]>([
  ["empty plan", { plan: { term: "t", courses: [] } }, "Add a course"],
  ["missing course", { catalog: [A] }, "B is unavailable"],
  [
    "missing selection",
    { plan: { term: "t", courses: [{ id: "A", sections: ["9L"] }] } },
    "unavailable section",
  ],
  ["missing lock", { locked: [{ courseId: "A", sectionId: "9L" }] }, "locked section is unavail"],
  ["blocked component", { blocked: [{ day: "T", start: 0, end: 1440 }] }, "No A R sections"],
  [
    "blocked lock",
    {
      locked: [{ courseId: "A", sectionId: "1R" }],
      blocked: [{ day: "T", start: 0, end: 1440 }],
    },
    "The locked A R section",
  ],
  [
    "two locks in a component",
    {
      locked: [
        { courseId: "A", sectionId: "1L" },
        { courseId: "A", sectionId: "2L" },
      ],
    },
    "The locked A L section",
  ],
  [
    "skipped lock",
    {
      locked: [{ courseId: "A", sectionId: "1R" }],
      skipped: [{ courseId: "A", component: "R" }],
    },
    "both locked and skipped",
  ],
  [
    "everything skipped",
    {
      skipped: [
        { courseId: "A", component: "L" },
        { courseId: "A", component: "R" },
        { courseId: "B", component: "L" },
      ],
    },
    "Every component is skipped",
  ],
  [
    "overlapping locks",
    {
      locked: [
        { courseId: "A", sectionId: "1L" },
        { courseId: "B", sectionId: "1L" },
      ],
    },
    "A 1L and B 1L overlap",
  ],
])("explains failure: %s", (_, changes, reason) => {
  expect(solve({ ...request([A, B]), ...changes })).toMatchObject({
    count: 0,
    counts: {},
    results: [],
    reason: expect.stringContaining(reason),
  });
});

test.each<[Ranking, string]>([
  ["compact", "compact"],
  ["free-days", "oneday"],
  ["late-start", "late"],
  ["earliest-finish", "early"],
  ["minimal-change", "current"],
])("ranks by %s", (ranking, expected) => {
  const options = course(
    "X",
    section("current", "L", meeting("M", 500, 560), meeting("T", 500, 560), meeting("T", 800, 900)),
    section("compact", "L", meeting("M", 540, 700), meeting("T", 540, 700)),
    section("oneday", "L", meeting("M", 540, 600), meeting("M", 900, 960)),
    section("late", "L", meeting("M", 900, 960), meeting("T", 900, 960), meeting("T", 1000, 1060)),
    section("early", "L", meeting("M", 480, 500), meeting("T", 480, 500), meeting("T", 510, 520)),
  );
  expect(picks(solve({ ...request([options], { X: ["current"] }), ranking }))[0]).toEqual([
    "X/" + expected,
  ]);
});

test("minimal-change finds the smallest repair within a small budget", () => {
  // Keeping P/0 forces both Q and R to change. Moving P instead is a single change, but a plain
  // depth-first search spends this budget on the schedules that keep P/0.
  const spread = (id: string, day: string, first: Meeting, count: number) =>
    course(
      id,
      section("0", "L", first),
      ...Array.from({ length: count }, (_, i) =>
        section(String(i + 1), "L", meeting(day, 600 + i * 60, 660 + i * 60)),
      ),
    );
  const catalog = [
    spread("P", "T", meeting("M", 480, 600), 5),
    spread("Q", "W", meeting("M", 480, 540), 8),
    spread("R", "R", meeting("M", 540, 600), 8),
    spread("S", "F", meeting("F", 480, 540), 8),
    spread("U", "S", meeting("S", 480, 540), 8),
  ];
  const selected = Object.fromEntries(catalog.map((c) => [c.id, ["0"]]));
  const result = solve({ ...request(catalog, selected), ranking: "minimal-change", budget: 500 });
  expect(result.exhaustive).toBe(false);
  expect(result.results[0].metrics.changedSelections).toBe(1);
  expect(picks(result)[0]).toEqual(["P/1", "Q/0", "R/0", "S/0", "U/0"]);
});

test("filling an empty component is not a change", () => {
  const { results } = solve({
    ...request([A, B], { A: ["2L"] }),
    ranking: "minimal-change",
  });
  expect(results.map((r) => r.metrics.changedSelections)).toEqual([0, 0, 1]);
});

test("metrics cover gaps, days and unverifiable meetings", () => {
  const options = course(
    "X",
    section(
      "1",
      "L",
      meeting("M", 700, 760),
      meeting("M", 540, 660),
      meeting("M", 560, 600),
      meeting("T", null, null),
    ),
    section("1R", "R"),
    section("1P", "P", meeting("W", 600, 660, { start: null })),
  );
  const [result] = solve(request([options, B])).results;
  expect(result.untimed).toEqual(
    ["1", "1R", "1P"].map((sectionId) => ({ courseId: "X", sectionId })),
  );
  expect(solve(request([A])).results[0].untimed).toBeUndefined();
  expect(solve(request([options])).results[0].metrics).toEqual({
    occupiedDays: 2,
    gapMinutes: 40,
    earliestStart: 540,
    latestEnd: 760,
    changedSelections: 0,
    untimed: 3,
  });
  const untimed = solve(request([course("U", section("1", "L"))]));
  expect(untimed.results[0].metrics).toMatchObject({
    occupiedDays: 0,
    earliestStart: null,
    latestEnd: null,
    untimed: 1,
  });
});

test("sections in separate parts of the term can share a time", () => {
  const first = course("A", section("1", "L", meeting("M", 540, 600, { end: "2027-02-20" })));
  const second = course("B", section("1", "L", meeting("M", 540, 600, { start: "2027-02-21" })));
  expect(solve(request([first, second])).count).toBe(1);
});

const rankings: Array<Ranking> = [
  "compact",
  "free-days",
  "late-start",
  "earliest-finish",
  "minimal-change",
];
const meetings = fc.array(
  fc
    .record({
      day: fc.constantFrom("M", "T", ""),
      a: fc.option(fc.integer({ min: 16, max: 22 }), { freq: 8 }),
      length: fc.integer({ min: 1, max: 3 }),
      dates: fc.constantFrom(
        {},
        {},
        { end: "2027-02-20" },
        { start: "2027-02-21" },
        { start: null },
      ),
    })
    .map(({ day, a, length, dates }) =>
      meeting(day, a === null ? null : a * 30, a === null ? null : (a + length) * 30, dates),
    ),
  { maxLength: 2 },
);
const problems = fc
  .array(
    fc.array(fc.record({ component: fc.constantFrom("L", "R"), meetings, roll: fc.nat(11) }), {
      minLength: 1,
      maxLength: 5,
    }),
    { minLength: 1, maxLength: 3 },
  )
  .chain((shape) => {
    const catalog = shape.map((sections, i) =>
      course(
        "C" + i,
        ...sections.map((s, j) => section(j + s.component, s.component, ...s.meetings)),
      ),
    );
    const pick = (test: (roll: number) => boolean) =>
      shape.flatMap((sections, i) =>
        sections.flatMap((s, j) =>
          test(s.roll) ? [{ courseId: "C" + i, sectionId: j + s.component }] : [],
        ),
      );
    const selected = pick((n) => n < 5);
    return fc.record({
      catalog: fc.constant(catalog),
      plan: fc.constant({
        term: "t",
        courses: catalog.map(({ id }) => ({
          id,
          sections: selected.filter((s) => s.courseId === id).map((s) => s.sectionId),
        })),
      }),
      locked: fc.constant(pick((n) => n === 4)),
      excluded: fc.constant(pick((n) => n === 11)),
      skipped: fc.subarray(
        catalog.flatMap(({ id }) => ["L", "R"].map((component) => ({ courseId: id, component }))),
        { maxLength: 2 },
      ),
      blocked: fc.array(
        fc.record({
          day: fc.constantFrom("M", "T"),
          start: fc.constantFrom(480, 570, 630),
          end: fc.constantFrom(510, 600, 660),
        }),
        { maxLength: 1 },
      ),
      ranking: fc.constantFrom(...rankings),
      limit: fc.nat(8),
    });
  });

type Picked = { course: Course; section: Section };

// Enumerate the cartesian product of every component, then apply each rule to whole schedules.
function bruteForce(input: Required<Omit<GenerationRequest, "budget">>) {
  const { catalog, plan, locked, excluded, skipped, blocked } = input;
  const groups: Array<Array<Picked>> = [];
  for (const c of catalog) {
    for (const component of new Set(c.sections.map((s) => s.component))) {
      if (!skipped.some((s) => s.courseId === c.id && s.component === component)) {
        groups.push(
          c.sections
            .filter((s) => s.component === component)
            .map((s) => ({ course: c, section: s })),
        );
      }
    }
  }
  if (!groups.length) {
    return [];
  }
  const product = groups.reduce<Array<Array<Picked>>>(
    (all, group) => all.flatMap((prior) => group.map((p) => [...prior, p])),
    [[]],
  );
  const has = (all: Array<Picked>, ref: { courseId: string; sectionId: string }) =>
    all.some((p) => p.course.id === ref.courseId && p.section.id === ref.sectionId);
  return product
    .filter(
      (all) =>
        locked.every((ref) => has(all, ref)) &&
        !excluded.some((ref) => has(all, ref)) &&
        all.every((p, i) =>
          p.section.meetings.every(
            (m) =>
              !blocked.some(
                (t) =>
                  t.day === m.day && m.a !== null && Math.max(m.a, t.start) < Math.min(m.b!, t.end),
              ) && all.slice(i + 1).every((q) => !q.section.meetings.some((n) => overlap(m, n))),
          ),
        ),
    )
    .map((all) => ({
      keys: all.map((p) => p.course.id + "/" + p.section.id),
      metrics: measure(all, plan),
    }));
}

// Measure occupied minutes directly instead of merging intervals.
function measure(all: Array<Picked>, plan: GenerationRequest["plan"]): Metrics {
  const timed = all.flatMap((p) => p.section.meetings).filter((m) => m.day && m.a !== null);
  let gapMinutes = 0;
  const days = new Set(timed.map((m) => m.day));
  for (const day of days) {
    const today = timed.filter((m) => m.day === day);
    const end = Math.max(...today.map((m) => m.b!));
    for (let t = Math.min(...today.map((m) => m.a!)); t < end; t += 30) {
      gapMinutes += today.some((m) => m.a! <= t && t < m.b!) ? 0 : 30;
    }
  }
  return {
    occupiedDays: days.size,
    gapMinutes,
    earliestStart: timed.length ? Math.min(...timed.map((m) => m.a!)) : null,
    latestEnd: timed.length ? Math.max(...timed.map((m) => m.b!)) : null,
    changedSelections: all.filter((p) => {
      const selected = plan.courses.find((c) => c.id === p.course.id)!.sections;
      return (
        !selected.includes(p.section.id) &&
        p.course.sections.some(
          (s) => s.component === p.section.component && selected.includes(s.id),
        )
      );
    }).length,
    untimed: all.filter(
      ({ section: s }) =>
        !s.meetings.length || s.meetings.some((m) => !m.day || m.a === null || !m.start || !m.end),
    ).length,
  };
}

function rank(ranking: Ranking, m: Metrics) {
  const primary = {
    compact: m.gapMinutes,
    "free-days": m.occupiedDays,
    "late-start": -(m.earliestStart ?? 0),
    "earliest-finish": m.latestEnd ?? 1440,
    "minimal-change": m.changedSelections,
  }[ranking];
  return [primary, m.changedSelections, m.gapMinutes, m.occupiedDays, m.untimed];
}

test("an exhaustive search matches brute force", () => {
  let feasible = 0;
  fc.assert(
    fc.property(problems, (input) => {
      const expected = bruteForce(input);
      feasible += Number(expected.length > 1);
      const counts: Record<string, number> = {};
      for (const key of expected.flatMap((s) => s.keys)) {
        counts[key] = (counts[key] ?? 0) + 1;
      }
      // The product is already in catalog order, which a stable sort keeps for ties.
      const sorted = expected.toSorted((x, y) => {
        const other = rank(input.ranking, y.metrics);
        return (
          rank(input.ranking, x.metrics)
            .map((value, i) => value - other[i])
            .find(Boolean) ?? 0
        );
      });
      const actual = solve({ ...input, budget: Infinity });
      expect(actual.exhaustive).toBe(true);
      expect(actual.count).toBe(expected.length);
      expect(actual.counts).toEqual(counts);
      expect(!!actual.reason).toBe(!expected.length);
      expect(picks(actual)).toEqual(sorted.slice(0, input.limit).map((s) => s.keys));
      expect(actual.results.map((r) => r.metrics)).toEqual(
        sorted.slice(0, input.limit).map((s) => s.metrics),
      );
    }),
    { numRuns: 1000 },
  );
  // Guard against generators drifting into mostly trivial problems.
  expect(feasible).toBeGreaterThan(200);
});

test("a partial search returns valid schedules and lower bounds", () => {
  fc.assert(
    fc.property(problems, fc.nat(30), (input, budget) => {
      const expected = new Map(bruteForce(input).map((s) => [s.keys.join(), s.metrics]));
      const full = solve({ ...input, budget: Infinity });
      const actual = solve({ ...input, budget });
      expect(actual.count).toBeLessThanOrEqual(expected.size);
      for (const [key, count] of Object.entries(actual.counts)) {
        expect(count).toBeLessThanOrEqual(full.counts[key]);
      }
      for (const [i, keys] of picks(actual).entries()) {
        expect(actual.results[i].metrics).toEqual(expected.get(keys.join()));
      }
      if (actual.exhaustive) {
        expect(actual).toEqual(full);
      }
      if (input.ranking === "minimal-change" && actual.results.length) {
        expect(actual.results[0].metrics.changedSelections).toBe(
          full.results[0].metrics.changedSelections,
        );
      }
    }),
    { numRuns: 1000 },
  );
});
