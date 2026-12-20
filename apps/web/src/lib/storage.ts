import { snapshot } from "@sabaq/shared";
import type { Plan, Section } from "@sabaq/shared";
import { section } from "@sabaq/shared/changes";
export type Named = Plan & { name: string };
export type Library = { plans: Array<Named>; active: number };
export const blank = (term = "spring-2027", name = "My schedule"): Named => ({
  term,
  name,
  courses: [],
});
export const initial = { plans: [blank()], active: 0 };
export function restore() {
  try {
    const raw = localStorage.getItem("sabaq");
    if (!raw) {
      return initial;
    }
    const data = JSON.parse(raw) as Library;
    if (
      !data.plans[data.active] ||
      !data.plans.every(
        ({ term, courses, name }) =>
          typeof name === "string" && snapshot.safeParse({ term, courses }).success,
      )
    ) {
      throw Error();
    }
    return {
      active: data.active,
      plans: data.plans.map(({ name, term, courses }) => ({ name, term, courses })),
    };
  } catch {
    return null;
  }
}
export function activeTerm() {
  const { plans, active } = restore() ?? initial;
  return plans[active].term;
}

export function persist(library: Library) {
  localStorage.setItem("sabaq", JSON.stringify(library));
}

// Removed marks a removal the student has already dismissed.
export type SeenSection = { code: string; section: Section; removed?: boolean };
/** Section details last shown to the student, by term and "COURSE/SECTION". */
export type Seen = Record<string, Record<string, SeenSection>>;
export function restoreSeen(): Seen {
  try {
    const seen = JSON.parse(localStorage.getItem("sabaq.seen") ?? "{}") as Seen;
    const valid = Object.values(seen)
      .flatMap((entries) => Object.values(entries))
      .every((entry) => typeof entry.code === "string" && section.safeParse(entry.section).success);
    return valid ? seen : {};
  } catch {
    return {};
  }
}
export function persistSeen(seen: Seen) {
  try {
    localStorage.setItem("sabaq.seen", JSON.stringify(seen));
  } catch {
    // Keep tracking in memory when storage is unavailable.
  }
}
