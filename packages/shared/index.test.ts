import { test, expect } from "vite-plus/test";
import { choose, slots, overlap, search, instructorMatches, conflictsFor } from "./index.ts";
const meeting = {
  day: "T",
  start: "2027-01-11",
  end: "2027-04-23",
  a: 540,
  b: 600,
  online: false,
  faculty: "A B",
  room: "",
  capacity: null,
  enrolled: null,
};
test("actual dates and times must intersect", () => {
  expect(overlap(meeting, meeting)).toBe(true);
  for (const changes of [
    { a: 600, b: 630 },
    { a: null },
    { start: "2027-04-21" },
    { start: "2027-05-01" },
    { day: "R" },
  ]) {
    expect(overlap(meeting, { ...meeting, ...changes })).toBe(false);
  }
});
test("aliases, previews and independent components", () => {
  for (const [id, part] of [
    ["CSCI152", "Lb"],
    ["MATH162", "R"],
  ]) {
    const course = {
      id,
      title: "",
      code: "ANT 214/SOC 214",
      credits: 6,
      us: 3,
      sections: ["1L", "10" + part, "2" + part].map((code) => ({
        id: code,
        component: code === "1L" ? "L" : part,
        meetings: [meeting],
      })),
    };
    expect(search(course, "soc214") && search(course, "ANT 214")).toBe(true);
    const plan = { term: "spring-2027", courses: [{ id, sections: ["1L"] }] };
    expect(slots(plan, [course], id + "/10" + part)).toHaveLength(2);
    expect(plan.courses[0].sections).toEqual(["1L"]);
    const next = choose(plan, course, course.sections[1]);
    expect(next.courses[0].sections).toEqual(["1L", "10" + part]);
    expect(choose(next, course, course.sections[2]).courses[0].sections).toEqual([
      "1L",
      "2" + part,
    ]);
  }
});
test("find instructors across sections and exclude the section being replaced", () => {
  const lecture = { id: "1L", component: "L", meetings: [meeting] };
  const alternative = { ...lecture, id: "2L" };
  const c = {
    id: "A",
    title: "Course",
    code: "A",
    credits: 6,
    us: 3,
    sections: [lecture, alternative],
  };
  const selected = slots({ term: "spring", courses: [{ id: "A", sections: ["1L"] }] }, [c]);
  expect(instructorMatches(c, "ab")).toEqual([lecture, alternative]);
  expect(conflictsFor(c, alternative, selected)).toEqual([]);
});
