import { overlap } from "./meetings.ts";
import type { Plan, Course, Section, Meeting } from "./index.ts";

export type Ranking = "compact" | "free-days" | "late-start" | "earliest-finish" | "minimal-change";
export type SectionRef = { courseId: string; sectionId: string };
export type GenerationRequest = {
  plan: Plan;
  catalog: Array<Course>;
  locked?: Array<SectionRef>;
  excluded?: Array<SectionRef>;
  /** Components to leave out of generated plans, including any current selection. */
  skipped?: Array<{ courseId: string; component: string }>;
  blocked?: Array<{ day: string; start: number; end: number }>;
  ranking?: Ranking;
  /** Maximum number of ranked results to return. Counting continues past it. */
  limit?: number;
  /** Maximum number of section choices to explore. */
  budget?: number;
};
export type Metrics = {
  occupiedDays: number;
  gapMinutes: number;
  earliestStart: number | null;
  latestEnd: number | null;
  changedSelections: number;
  /** Sections with missing meeting days, times or dates, so conflicts cannot be ruled out. */
  untimed: number;
};
export type ScheduleResult = {
  plan: Plan;
  metrics: Metrics;
  /** The sections counted by metrics.untimed. Absent when there are none. */
  untimed?: Array<SectionRef>;
};
export type GenerationResult = {
  results: Array<ScheduleResult>;
  /** When false, the search hit its budget and count and counts are lower bounds. */
  exhaustive: boolean;
  count: number;
  /** Schedules found containing each section, keyed by courseId/sectionId. */
  counts: Record<string, number>;
  /** Why there are no results. Absent when a schedule was found. */
  reason?: string;
};
type Candidate = {
  courseId: string;
  section: Section;
  domain: number;
  order: number;
  changed: boolean;
  conflicts: Set<Candidate>;
};

function isUntimed({ meetings }: Section) {
  return (
    !meetings.length ||
    meetings.some((m) => !m.day || m.a === null || m.b === null || !m.start || !m.end)
  );
}

function metrics(selection: Array<Candidate>): Metrics {
  const days = new Map<string, Array<{ a: number; b: number }>>();
  let earliestStart: number | null = null,
    latestEnd: number | null = null,
    changedSelections = 0,
    untimed = 0;
  for (const { section, changed } of selection) {
    if (changed) {
      changedSelections++;
    }
    if (isUntimed(section)) {
      untimed++;
    }
    for (const { day, a, b } of section.meetings) {
      if (!day || a === null || b === null) {
        continue;
      }
      earliestStart = Math.min(earliestStart ?? a, a);
      latestEnd = Math.max(latestEnd ?? b, b);
      const times = days.get(day) ?? [];
      times.push({ a, b });
      days.set(day, times);
    }
  }
  let gapMinutes = 0;
  for (const times of days.values()) {
    times.sort((x, y) => x.a - y.a);
    let end = times[0].b;
    for (const { a, b } of times) {
      gapMinutes += Math.max(0, a - end);
      end = Math.max(end, b);
    }
  }
  return {
    occupiedDays: days.size,
    gapMinutes,
    earliestStart,
    latestEnd,
    changedSelections,
    untimed,
  };
}

function compare(a: Metrics, b: Metrics, ranking: Ranking) {
  const gaps = a.gapMinutes - b.gapMinutes;
  const days = a.occupiedDays - b.occupiedDays;
  const changes = a.changedSelections - b.changedSelections;
  const primary = {
    compact: gaps,
    "free-days": days,
    "minimal-change": changes,
    "late-start": (b.earliestStart ?? 0) - (a.earliestStart ?? 0),
    "earliest-finish": (a.latestEnd ?? 1440) - (b.latestEnd ?? 1440),
  };
  return primary[ranking] || changes || gaps || days || a.untimed - b.untimed;
}

function intersects(a: Array<Meeting>, b: Array<Meeting>) {
  return a.some((x) => b.some((y) => overlap(x, y)));
}

function changeBounds(domains: Array<Array<Candidate>>) {
  return {
    least: domains.filter((d) => d.every((c) => c.changed)).length,
    most: domains.filter((d) => d.some((c) => c.changed)).length,
  };
}

export function solve({
  plan,
  catalog,
  blocked = [],
  locked = [],
  excluded = [],
  skipped = [],
  ranking = "compact",
  limit = 20,
  budget = 50_000,
}: GenerationRequest): GenerationResult {
  const result: GenerationResult = { count: 0, counts: {}, results: [], exhaustive: true };
  const fail = (reason: string) => ({ ...result, reason });
  const domains: Array<Array<Candidate>> = [];
  if (!plan.courses.length) {
    return fail("Add a course to generate schedules.");
  }
  for (const lock of locked) {
    if (
      !plan.courses.some((c) => c.id === lock.courseId) ||
      !catalog.find((c) => c.id === lock.courseId)?.sections.some((s) => s.id === lock.sectionId)
    ) {
      return fail("A locked section is unavailable. Review your locks.");
    }
  }
  const items = plan.courses.filter((c, i, all) => all.findIndex((x) => x.id === c.id) === i);
  for (const item of items) {
    const course = catalog.find((c) => c.id === item.id);
    if (!course?.sections.length) {
      return fail(item.id + " is unavailable. Review your courses.");
    }
    if (item.sections.some((id) => !course.sections.some((s) => s.id === id))) {
      return fail(course.code + " has an unavailable section. Review your selections.");
    }
    const groups = new Map<string, Array<Section>>();
    for (const section of course.sections) {
      const group = groups.get(section.component) ?? [];
      group.push(section);
      groups.set(section.component, group);
    }
    for (const [component, sections] of groups) {
      const current = sections.find((s) => item.sections.includes(s.id));
      const locks = locked.filter(
        (l) => l.courseId === course.id && sections.some((s) => s.id === l.sectionId),
      );
      if (skipped.some((s) => s.courseId === course.id && s.component === component)) {
        if (locks.length) {
          return fail(
            course.code + " " + component + " is both locked and skipped. Remove one of them.",
          );
        }
        continue;
      }
      const domain: Array<Candidate> = [];
      for (const [order, section] of sections.entries()) {
        if (
          locks.some((l) => l.sectionId !== section.id) ||
          excluded.some((e) => e.courseId === course.id && e.sectionId === section.id)
        ) {
          continue;
        }
        if (
          section.meetings.some(
            ({ day, a, b }) =>
              a !== null &&
              b !== null &&
              blocked.some((t) => t.day === day && t.start < t.end && a < t.end && t.start < b),
          )
        ) {
          continue;
        }
        domain.push({
          courseId: item.id,
          section,
          domain: domains.length,
          order,
          changed: !!current && !item.sections.includes(section.id),
          conflicts: new Set(),
        });
      }
      if (!domain.length) {
        return fail(
          locks.length
            ? "The locked " +
                course.code +
                " " +
                component +
                " section does not match your other locks, exclusions or blocked times."
            : "No " +
                course.code +
                " " +
                component +
                " sections match your filters. Check locks, exclusions and blocked times.",
        );
      }
      domain.sort((a, b) => Number(a.changed) - Number(b.changed));
      for (const prior of domains) {
        for (const x of domain) {
          for (const y of prior) {
            if (intersects(x.section.meetings, y.section.meetings)) {
              x.conflicts.add(y);
              y.conflicts.add(x);
            }
          }
        }
      }
      domains.push(domain);
    }
  }

  if (!domains.length) {
    return fail("Every component is skipped. Include at least one to generate schedules.");
  }

  // Both arrays follow domain order, which keeps ties and output independent of search order.
  const chosen: Array<Candidate> = Array.from({ length: domains.length });
  const best: Array<{ selection: Array<Candidate>; metrics: Metrics }> = [];
  function order(a: (typeof best)[number], b: (typeof best)[number]) {
    const difference = compare(a.metrics, b.metrics, ranking);
    if (difference) {
      return difference;
    }
    const i = a.selection.findIndex((c, j) => c !== b.selection[j]);
    return i < 0 ? 0 : a.selection[i].order - b.selection[i].order;
  }
  function record() {
    result.count++;
    for (const c of chosen) {
      const key = c.courseId + "/" + c.section.id;
      result.counts[key] = (result.counts[key] ?? 0) + 1;
    }
    const entry = { selection: [...chosen], metrics: metrics(chosen) };
    const index = best.findIndex((other) => order(entry, other) < 0);
    best.splice(index < 0 ? best.length : index, 0, entry);
    if (best.length > limit) {
      best.pop();
    }
  }

  // With changes set, visit only schedules that change exactly that many selections.
  function search(remaining: Array<Array<Candidate>>, changes?: number) {
    if (changes !== undefined) {
      const { least, most } = changeBounds(remaining);
      if (changes < least || changes > most) {
        return;
      }
    }
    if (!remaining.length) {
      record();
      return;
    }
    const next = remaining.reduce((a, b) => (a.length <= b.length ? a : b));
    const rest = remaining.filter((d) => d !== next);
    for (const option of next) {
      if (budget-- <= 0) {
        result.exhaustive = false;
        return;
      }
      const reduced = rest.map((d) => d.filter((c) => !option.conflicts.has(c)));
      if (reduced.some((d) => !d.length)) {
        continue;
      }
      chosen[option.domain] = option;
      search(reduced, changes === undefined ? undefined : changes - Number(option.changed));
      if (!result.exhaustive) {
        return;
      }
    }
  }
  if (ranking === "minimal-change") {
    // Search by number of changes so the smallest repair survives a partial search.
    const { least, most } = changeBounds(domains);
    for (let changes = least; changes <= most && result.exhaustive; changes++) {
      search(domains, changes);
    }
  } else {
    search(domains);
  }
  if (!result.count && result.exhaustive) {
    const label = (domain: Array<Candidate>) => {
      const { courseId, section } = domain[0];
      const code = catalog.find((c) => c.id === courseId)!.code;
      return code + " " + (domain.length === 1 ? section.id : section.component);
    };
    for (const [i, group] of domains.entries()) {
      const incompatible = domains
        .slice(0, i)
        .find((other) => group.every((x) => other.every((y) => x.conflicts.has(y))));
      if (incompatible) {
        return fail(
          "No combination fits. " +
            label(incompatible) +
            " and " +
            label(group) +
            " overlap for every remaining choice. Review these components or change your filters.",
        );
      }
    }
  }
  if (!result.count) {
    return fail(
      result.exhaustive
        ? "No combination fits without overlaps. Try removing a lock, skipping a component or relaxing your filters."
        : "Search limit reached before finding a match. Try locking more sections.",
    );
  }
  result.results = best.map(({ selection, metrics: score }) => ({
    plan: {
      term: plan.term,
      courses: items.map(({ id }) => ({
        id,
        sections: selection.filter((c) => c.courseId === id).map((c) => c.section.id),
      })),
    },
    metrics: score,
    ...(score.untimed && {
      untimed: selection
        .filter((c) => isUntimed(c.section))
        .map((c) => ({ courseId: c.courseId, sectionId: c.section.id })),
    }),
  }));
  return result;
}
