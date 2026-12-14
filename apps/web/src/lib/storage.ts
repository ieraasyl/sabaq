import { snapshot } from "@sabaq/shared";
import type { Plan } from "@sabaq/shared";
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
export function persist(library: Library) {
  localStorage.setItem("sabaq", JSON.stringify(library));
}
