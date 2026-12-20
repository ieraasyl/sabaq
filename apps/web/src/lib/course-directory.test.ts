import { expect, test } from "vite-plus/test";
import type { Course } from "@sabaq/shared";
import history from "../../../../data/prerequisite-history.json";
import { courseDirectory } from "./course-directory";

function course(code: string, title: string): Course {
  return {
    id: code.replaceAll(" ", "").split("/")[0],
    code,
    title,
    credits: 6,
    us: 3,
    sections: [],
  };
}

const writing = course("WLL 235/WCS 260", "Creative Writing");
const seminar = course("WLL 410", "Seminar");
const ref = "WCS 260 Creative Writing (123) (C- and above)";

test("links exact references without evaluating conditions or duplicating related courses", () => {
  const value = `(${ref} OR ${ref}) AND permission`;
  const directory = courseDirectory("now", [writing, seminar], {
    [seminar.id]: [{ page: 1, context: "", fields: [value, "", "", "", "", "", ""] }],
  });
  expect(directory.references(value, seminar.id).map((link) => link.start)).toEqual([
    1,
    value.lastIndexOf("WCS"),
  ]);
  expect(directory.related.get(writing.id)).toEqual(new Set([seminar]));
  expect(directory.references(ref, writing.id)).toEqual([]);
  expect(directory.references(ref.replace("Creative", "Academic"), seminar.id)).toEqual([]);
  const duplicate = course("ABC 100/WCS 260", writing.title);
  const ambiguous = courseDirectory("now", [writing, duplicate]);
  expect(ambiguous.references(ref, seminar.id)).toEqual([]);
});

test("keeps older titles searchable without restoring outdated rules or mixing schedules", () => {
  const old = { code: "WCS 260", title: "Academic Writing" };
  const archive = {
    forTerm: "now",
    terms: [
      { id: 2, term: "Fall 2026", courses: [] },
      {
        id: 1,
        term: "Spring 2026",
        courses: [{ ...old, credits: 6, us: 3, fields: [ref, "", ""] }],
      },
    ],
    schedules: [
      { ...old, terms: [1] },
      { code: "WCS 260", title: writing.title, terms: [2] },
    ],
  };
  const directory = courseDirectory("now", [writing], {}, archive);
  expect(directory.courses.size).toBe(2);
  const past = [...directory.courses.values()].find((c) => !("sections" in c))!;
  expect(past).toMatchObject({ ...old, listing: undefined });
  expect(directory.references(ref.replace("Creative", "Academic"), seminar.id)).toEqual([]);
  expect(directory.scheduled(writing)).toEqual([{ id: 2, term: "Fall 2026", code: "WCS 260" }]);
  expect(directory.scheduled(past)).toEqual([{ id: 1, term: "Spring 2026", code: "WCS 260" }]);
  expect(courseDirectory("another", [writing], {}, archive).courses.size).toBe(1);
});

test("every archived schedule has a matching course, including cross-listed aliases", () => {
  const directory = courseDirectory(history.forTerm, [], {}, history);
  for (const { code, title, terms } of history.schedules) {
    const [link] = directory.references(`${code} ${title} (1) (P)`, "test");
    expect(link, code).toBeDefined();
    expect(
      directory
        .scheduled(link.course)
        .filter((t) => t.code === code)
        .map((t) => t.id),
    ).toEqual(expect.arrayContaining(terms));
  }
});
