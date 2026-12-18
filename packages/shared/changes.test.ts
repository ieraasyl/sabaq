import { expect, test } from "vite-plus/test";
import { sectionChanges, visibleChange, sameClasses } from "./changes.ts";
import type { Meeting } from "./index.ts";

const base: Meeting = {
  day: "M",
  start: "2027-01-11",
  end: "2027-04-23",
  a: 630,
  b: 705,
  online: false,
  faculty: "Ada",
  room: "6.507 - cap:72",
  capacity: 30,
  enrolled: 0,
};
const section = (...meetings: Array<Partial<Meeting>>) => ({
  id: "1L",
  component: "L",
  meetings: meetings.map((m) => ({ ...base, ...m })),
});

test.each([
  ["meeting order", section({}, { day: "W" }), section({ day: "W" }, {}), []],
  ["enrollment", section({}), section({ enrolled: 12 }), []],
  ["room capacity", section({}), section({ room: "6.507 - cap:80" }), []],
  ["a move", section({}, { day: "W" }), section({ day: "T" }, { day: "R" }), ["time"]],
  ["a dropped meeting", section({}, { day: "W" }), section({}), ["time"]],
  ["going online", section({}), section({ day: "", a: null, b: null, online: true }), ["time"]],
  [
    "rooms swapped between days",
    section({ room: "A" }, { day: "W", room: "B" }),
    section({ room: "B" }, { day: "W", room: "A" }),
    ["room"],
  ],
  [
    "everything else",
    section({}),
    section({ end: "2027-04-30", room: "A", faculty: "Grace", capacity: 20 }),
    ["dates", "room", "instructor", "seats"],
  ],
])("classifies %s", (_, before, after, kinds) => {
  expect(sectionChanges(before, after)).toEqual(kinds);
});

test("instructor formatting leaves schedules and old history intact for real edits", () => {
  const before = {
    id: "SSH111",
    code: "SSH 111",
    title: "Writing",
    credits: 6,
    us: 3,
    sections: [section({ faculty: "Neafie, Jessica" })],
  };
  const after = { ...before, sections: [section({ faculty: "Jessica Neafie" })] };
  const change = { id: before.id, before, after };
  expect(sameClasses([before], [after])).toBe(true);
  expect(visibleChange(change)).toBeNull();
  expect(
    visibleChange({ ...change, after: { ...after, title: "New title" } })?.after?.sections,
  ).toEqual([]);
  expect(
    sectionChanges(before.sections[0], section({ faculty: "Jessica Neafie", room: "B" })),
  ).toEqual(["room"]);
  expect(sectionChanges(before.sections[0], section({ faculty: "Jessica Smith" }))).toEqual([
    "instructor",
  ]);
  expect(
    sectionChanges(
      section({ faculty: "Castro Castilla, Alejandro Javier" }),
      section({ faculty: "Alejandro Javier Castro Castilla" }),
    ),
  ).toEqual([]);
  expect(sectionChanges(section({ faculty: "A, B, C" }), section({ faculty: "B C A" }))).toEqual([
    "instructor",
  ]);
});
