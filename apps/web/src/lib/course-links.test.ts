import { expect, test } from "vite-plus/test";
import { courseLinks } from "./course-links";
import { meeting } from "./meeting.fixture";

const course = {
  id: "ANT214",
  code: "ANT 214/SOC 214",
  title: "Qualitative Methods",
  credits: 6,
  us: 3,
  sections: [{ id: "1S", component: "S", meetings: [meeting] }],
};

test("cross-listed courses use the primary NuSpace code and the combined SeatWatch slug", () => {
  expect(courseLinks("fall-2026", course).map((link) => link.href)).toEqual([
    "https://courses.nuspace.kz/stats?course=ANT+214",
    "https://seatwatch.fyi/courses/fall-2026/ant-214soc-214/",
  ]);
});

test("a single-letter suffix belongs to the course code on both sites", () => {
  const nursing = { ...course, code: "NUR 212/L" };
  expect(courseLinks("spring-2025", nursing).map((link) => link.href)).toEqual([
    "https://courses.nuspace.kz/stats?course=NUR+212%2FL",
    "https://seatwatch.fyi/courses/spring-2025/nur-212l/",
  ]);
});

test("missing NuSpace courses still link to SeatWatch for the selected term", () => {
  const missing = { ...course, id: "NUSM411B", code: "NUSM 411b" };
  expect(courseLinks("spring-2027", missing).map((link) => link.href)).toEqual([
    "https://seatwatch.fyi/courses/spring-2027/nusm-411b/",
  ]);
  expect(courseLinks("fall-2027", missing)).toHaveLength(2);
});

test("SeatWatch availability depends on published capacity, not remaining seats", () => {
  const zero = { id: "1S", component: "S", meetings: [{ ...meeting, capacity: 0 }] };
  const full = { ...zero, id: "2S", meetings: [{ ...meeting, enrolled: meeting.capacity }] };
  const links = courseLinks("spring-2027", { ...course, sections: [zero] });
  expect(links.map((link) => link.site)).toEqual(["NuSpace"]);
  expect(courseLinks("spring-2027", { ...course, sections: [zero, full] })).toHaveLength(2);
});

test("archived links respect each site's coverage", () => {
  expect(courseLinks("spring-2024", course).map((link) => link.site)).toEqual(["NuSpace"]);
  const missing = { ...course, code: "PLS 496", id: "PLS496" };
  expect(courseLinks("spring-2025", missing)).toEqual([]);
  expect(courseLinks("fall-2025", missing).map((link) => link.site)).toEqual(["SeatWatch"]);
});
