import { useEffect, useState } from "react";
import { conflictsFor, slots } from "@sabaq/shared";
import type { Course, Plan, Section } from "@sabaq/shared";
import { sectionDiff } from "@/lib/changes";
import { persistSeen, restoreSeen } from "@/lib/storage";
import type { Seen } from "@/lib/storage";

export type PlanChange = {
  courseId: string;
  section: Section;
  label: string;
  status: "removed" | "returned" | "changed";
  overlaps: Array<string>;
  diff: ReturnType<typeof sectionDiff>;
};

const keysOf = (plan: Plan) =>
  plan.courses.flatMap((item) => item.sections.map((id) => item.id + "/" + id));

function find(catalog: Array<Course>, key: string) {
  const [courseId, id] = key.split("/");
  const course = catalog.find((c) => c.id === courseId);
  return { courseId, id, course, section: course?.sections.find((s) => s.id === id) };
}

/** Records newly selected sections and forgets those no plan uses. */
export function track(seen: Seen, plans: Array<Plan>, term: string, catalog: Array<Course>): Seen {
  // An unknown term also returns an empty catalog, which says nothing about removals.
  if (!catalog.length) {
    return seen;
  }
  const known = seen[term] ?? {};
  const keys = new Set(plans.filter((p) => p.term === term).flatMap(keysOf));
  const entries = [...keys].flatMap((key) => {
    const { course, section } = find(catalog, key);
    const entry = known[key] ?? (course && section && { code: course.code, section });
    return entry ? [[key, entry] as const] : [];
  });
  const unchanged =
    entries.length === Object.keys(known).length && entries.every(([key]) => key in known);
  return unchanged ? seen : { ...seen, [term]: Object.fromEntries(entries) };
}

const rank = ({ status, overlaps, diff }: PlanChange) =>
  status === "removed"
    ? 0
    : overlaps.length
      ? 1
      : status === "returned" || diff.some(({ kind }) => kind === "time")
        ? 2
        : 3;

export function changesIn(seen: Seen, plan: Plan, catalog: Array<Course>) {
  const known = seen[plan.term];
  if (!catalog.length || !known) {
    return [];
  }
  // The catalog as last seen, to tell new conflicts from those already accepted.
  const past = catalog.map((course) => {
    const item = plan.courses.find((c) => c.id === course.id);
    const old = item?.sections.flatMap((id) => known[course.id + "/" + id]?.section ?? []) ?? [];
    const rest = course.sections.filter((s) => !old.some((o) => o.id === s.id));
    return { ...course, sections: [...rest, ...old] };
  });
  const current = slots(plan, catalog);
  const previous = slots(plan, past);
  const changes = keysOf(plan).flatMap((key): Array<PlanChange> => {
    const entry = known[key];
    if (!entry) {
      return [];
    }
    const { courseId, id, course, section } = find(catalog, key);
    const common = { courseId, label: entry.code + " " + id, overlaps: [], diff: [] };
    if (!course || !section) {
      return entry.removed ? [] : [{ ...common, section: entry.section, status: "removed" }];
    }
    const diff = sectionDiff(entry.section, section);
    if (!diff.length && !entry.removed) {
      return [];
    }
    const rescheduled = diff.some(({ kind }) => kind === "time" || kind === "dates");
    const before = new Set(
      entry.removed ? [] : conflictsFor(course, entry.section, previous).map((m) => m.label),
    );
    const overlaps =
      rescheduled || entry.removed
        ? [...new Set(conflictsFor(course, section, current).map((m) => m.label))].filter(
            (label) => !before.has(label),
          )
        : [];
    return [{ ...common, section, diff, overlaps, status: entry.removed ? "returned" : "changed" }];
  });
  return changes.sort((a, b) => rank(a) - rank(b));
}

export function acknowledge(seen: Seen, plan: Plan, catalog: Array<Course>): Seen {
  const known = { ...seen[plan.term] };
  for (const key of keysOf(plan)) {
    const { course, section } = find(catalog, key);
    if (course && section) {
      known[key] = { code: course.code, section };
    } else if (known[key]) {
      known[key] = { ...known[key], removed: true };
    }
  }
  return { ...seen, [plan.term]: known };
}

/** Compares the active plan with the section details this browser last showed. */
export function useSeenSections({
  plan,
  plans,
  catalog,
  enabled,
}: {
  plan: Plan;
  plans: Array<Plan>;
  catalog: Array<Course>;
  enabled: boolean;
}) {
  const [seen, setSeen] = useState(restoreSeen);
  const next = enabled ? track(seen, plans, plan.term, catalog) : seen;
  if (next !== seen) {
    setSeen(next);
  }
  useEffect(() => {
    if (enabled) {
      persistSeen(seen);
    }
  }, [seen, enabled]);
  return {
    changes: enabled ? changesIn(next, plan, catalog) : [],
    dismiss: () => setSeen(acknowledge(next, plan, catalog)),
  };
}
