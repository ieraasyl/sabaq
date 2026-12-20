import { useEffect, useMemo, useState } from "react";
import type { Course, Plan } from "@sabaq/shared";
import { matchPriority, schools } from "@sabaq/shared/priorities";
import type { PriorityMatch, Profile } from "@sabaq/shared/priorities";

type History = Record<string, Array<string>>;
type Settings = { profile: Profile; seen: History };
const key = (term: string) => "sabaq.priorities." + term;
const valid = (cells: unknown): cells is Array<string> =>
  Array.isArray(cells) && cells.length === 4 && cells.every((x) => typeof x === "string");

function restore(term: string) {
  try {
    const data = JSON.parse(localStorage.getItem(key(term)) ?? "null") as Settings | null;
    const p = data?.profile;
    if (
      p &&
      Object.hasOwn(schools, p.school) &&
      schools[p.school].includes(p.program) &&
      Number.isInteger(p.year) &&
      p.year >= 1 &&
      p.year <= 7 &&
      (p.pending === null || typeof p.pending === "boolean") &&
      data &&
      Object.values(data.seen).every(valid)
    ) {
      return data;
    }
  } catch {
    // Storage can be blocked or contain an older profile format.
  }
  return null;
}

function evaluate(catalog: Array<Course>, profile: Profile) {
  return new Map<string, PriorityMatch>(
    catalog.map((c) => [
      c.id,
      valid(c.priorities)
        ? matchPriority(c.priorities, profile)
        : {
            label: "Needs review",
            explanation: "Priority data unavailable. Check the registrar report.",
          },
    ]),
  );
}

// Catalog browsing must leave the planner's saved change notices untouched.
export function savedPriorities(term: string, catalog: Array<Course>) {
  const settings = restore(term);
  return settings ? evaluate(catalog, settings.profile) : undefined;
}

// Keep the original cells so matcher updates cannot masquerade as registrar changes.
function trackPriorities(seen: History, plans: Array<Plan>, term: string, catalog: Array<Course>) {
  if (!catalog.length) {
    return seen;
  }
  const ids = new Set(
    plans.filter((p) => p.term === term).flatMap((p) => p.courses.map((c) => c.id)),
  );
  const next: History = {};
  for (const id of ids) {
    const cells = Object.hasOwn(seen, id) ? seen[id] : catalog.find((c) => c.id === id)?.priorities;
    if (valid(cells)) {
      next[id] = cells;
    }
  }
  return Object.keys(next).length === Object.keys(seen).length &&
    Object.keys(next).every((id) => Object.hasOwn(seen, id))
    ? seen
    : next;
}

export function usePriorities(
  plan: Plan,
  plans: Array<Plan>,
  catalog: Array<Course>,
  enabled: boolean,
) {
  const { term } = plan;
  const [state, setState] = useState(() => ({ term, data: restore(term) }));
  if (state.term !== term) {
    setState({ term, data: restore(term) });
  }
  const data = state.data;
  const profile = data?.profile ?? null;
  const results = useMemo(
    () => (profile ? evaluate(catalog, profile) : new Map<string, PriorityMatch>()),
    [catalog, profile],
  );
  const seen = enabled && data ? trackPriorities(data.seen, plans, term, catalog) : data?.seen;
  if (state.term === term && data && seen && seen !== data.seen) {
    setState({ term, data: { ...data, seen } });
  }
  useEffect(() => {
    if (!enabled) {
      return;
    }
    try {
      if (data) {
        localStorage.setItem(key(term), JSON.stringify(data));
      } else {
        localStorage.removeItem(key(term));
      }
    } catch {
      // Keep working in memory when storage is unavailable.
    }
  }, [term, data, enabled]);
  const changes =
    enabled && profile && seen
      ? plan.courses.flatMap(({ id }) => {
          const course = catalog.find((c) => c.id === id);
          if (!course || !valid(course.priorities) || !valid(seen[id])) {
            return [];
          }
          if (course.priorities.every((cell, i) => cell === seen[id][i])) {
            return [];
          }
          const before = matchPriority(seen[id], profile).label;
          const after = results.get(id)?.label;
          return after && before !== after
            ? [{ id, code: course.code, before, after, cells: course.priorities }]
            : [];
        })
      : [];
  return {
    profile,
    results,
    changes,
    save: (value: Profile | null) =>
      setState({ term, data: value ? { profile: value, seen: {} } : null }),
    dismiss: () => {
      if (!data || !seen) {
        return;
      }
      const next = { ...seen };
      for (const change of changes) {
        next[change.id] = change.cells;
      }
      setState({ term, data: { ...data, seen: next } });
    },
  };
}
export type Priorities = ReturnType<typeof usePriorities>;
