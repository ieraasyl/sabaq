import type { Course, Rule } from "@sabaq/shared";

type Identity = Pick<Course, "code" | "title">;
type Term = { id: number; term: string };
type Listing = Pick<Course, "credits" | "us"> & { fields: Array<string> };
type Archive = {
  forTerm: string;
  terms: Array<Term & { courses: Array<Identity & Listing> }>;
  schedules: Array<Identity & { terms: Array<number> }>;
};

type PastCourse = Identity & { id: string; listing?: Listing & { term: string } };
export type CatalogEntry = Course | PastCourse;
export type Directory = ReturnType<typeof courseDirectory>;

const normalize = (text: string) => text.toUpperCase().replaceAll(/\s/g, "");
// A suffix like NUR 212/L is part of the code. A second department starts a cross-listing.
export const courseCodes = (code: string) => code.split(/\/(?=\s*[A-Z]{2,})/i);
const aliases = (code: string) => courseCodes(code).map(normalize);

// A code can be reused for a different title. Match both, including cross-listings.
export function courseDirectory(
  term: string,
  catalog: Array<Course>,
  rules?: Record<string, Array<Rule>>,
  history?: Archive,
) {
  const archive = history?.forTerm === term ? history : undefined;
  const courses = new Map<string, CatalogEntry>();
  const byTitle = new Map<string, CatalogEntry | null>();
  const liveCodes = new Set(catalog.flatMap((course) => aliases(course.code)));
  const dates = new Map<string, Map<number, string>>();

  function register(course: CatalogEntry, code = course.code) {
    courses.set(course.id, course);
    for (const alias of aliases(code)) {
      const key = alias + "|" + normalize(course.title);
      if (!byTitle.has(key)) {
        byTitle.set(key, course);
      } else if (byTitle.get(key) !== course) {
        byTitle.set(key, null);
      }
    }
  }

  function find(code: string, title: string) {
    const matches = new Set(
      aliases(code).map((alias) => byTitle.get(alias + "|" + normalize(title))),
    );
    matches.delete(undefined);
    return matches.size === 1 ? (matches.values().next().value ?? undefined) : undefined;
  }

  function addPast({ code, title }: Identity, listing?: PastCourse["listing"]) {
    const course = {
      code,
      title,
      listing,
      id: "past:" + encodeURIComponent(normalize(code + "|" + title)),
    };
    register(course);
    return course;
  }

  for (const course of catalog) {
    register(course);
  }
  for (const { term, courses } of archive?.terms ?? []) {
    for (const course of courses) {
      if (!aliases(course.code).some((alias) => liveCodes.has(alias))) {
        addPast(course, { ...course, term });
      }
    }
  }
  // Register full cross-listings before single aliases. Keep the original code for each workbook lookup.
  const rows = (archive?.schedules ?? []).toSorted(
    (a, b) => courseCodes(b.code).length - courseCodes(a.code).length,
  );
  for (const row of rows) {
    const course = find(row.code, row.title) ?? addPast(row);
    if (!("sections" in course) && row.code !== course.code) {
      register(course, row.code);
    }
    const ids = dates.get(course.id) ?? new Map<number, string>();
    for (const id of row.terms) {
      ids.set(id, row.code);
    }
    dates.set(course.id, ids);
  }

  // Decorate only the code. Leave grades, conditions and AND/OR grouping as published.
  function references(text: string, source: string) {
    const links = [];
    const pattern =
      /\b([A-Z]{2,5} ?\d{3}[\w.]*(?:\s*\/\s*(?:[A-Z]{2,5} ?\d{3}[\w.]*|[A-Z]))*) (.+?) \(\d+\) \(/g;
    for (const match of text.matchAll(pattern)) {
      const [, code, title] = match;
      const course = find(code, title);
      if (!course || course.id === source) {
        continue;
      }
      if (!("sections" in course) && aliases(code).some((alias) => liveCodes.has(alias))) {
        continue;
      }
      links.push({ course, code, start: match.index });
    }
    return links;
  }

  function ruleFields(course: CatalogEntry) {
    if (!("sections" in course)) {
      return course.listing?.fields;
    }
    const entries = rules?.[course.id];
    return entries?.length === 1 ? entries[0].fields : undefined;
  }

  const related = new Map<string, Set<CatalogEntry>>();
  for (const course of courses.values()) {
    for (const link of references(ruleFields(course)?.[0] ?? "", course.id)) {
      const group = related.get(link.course.id) ?? new Set<CatalogEntry>();
      group.add(course);
      related.set(link.course.id, group);
    }
  }

  return {
    term,
    ruleFields,
    courses,
    references,
    related,
    scheduled(course: CatalogEntry) {
      const codes = dates.get(course.id);
      return (
        archive?.terms.flatMap(({ id, term }) => {
          const code = codes?.get(id);
          return code ? [{ id, term, code }] : [];
        }) ?? []
      );
    },
  };
}
