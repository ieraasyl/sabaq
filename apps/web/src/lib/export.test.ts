import { expect, test } from "vite-plus/test";
import ICAL from "ical.js";
import { calendar } from "./export";
import { meeting } from "@/lib/meeting.fixture";
test("Thursday recurrence includes final day", () => {
  const data = calendar(
    "spring-2027",
    [
      {
        ...meeting,
        label: "ANT 110 1L",
        section: "1L",
        code: "ANT 110",
        course: "ANT110",
        preview: false,
        color: 0,
      },
    ],
    30,
  );
  const event = new ICAL.Event(
    new ICAL.Component(ICAL.parse(data)).getFirstSubcomponent("vevent")!,
  );
  const iter = event.iterator();
  const seen = [];
  for (let next = iter.next(); next; next = iter.next()) {
    seen.push(next.toString());
  }
  // Spring break removes March 4.
  expect(seen).toHaveLength(14);
  expect(seen[0]).toBe("2027-01-14T09:00:00");
  expect(seen.at(-1)).toBe("2027-04-22T09:00:00");
  expect(event.summary).toBe("ANT 110 1L: Introduction to Anthropology");
  expect(event.description).toBe("Instructor: Ada");
  const alarm = event.component.getFirstSubcomponent("valarm")!;
  expect(alarm.getFirstPropertyValue("description")).toBe(event.summary);
  expect(alarm.getFirstPropertyValue("action")).toBe("DISPLAY");
  expect(alarm.getFirstPropertyValue("trigger")?.toString()).toBe("-PT30M");
  const vcalendar = new ICAL.Component(ICAL.parse(data));
  expect(vcalendar.getFirstPropertyValue("x-wr-calname")).toBe("Spring 2027");
  expect(event.startDate.zone.tzid).toBe("Asia/Almaty");
  expect(event.location).toBe("Hall, A");
});

const lecture = {
  ...meeting,
  start: "2027-01-13",
  end: "2027-01-21",
  label: "ANT 110 1L",
  section: "1L",
  code: "ANT 110",
  course: "ANT110",
  preview: false,
  color: 0,
};

test("a grouped series starts midweek and stops before the final Friday", () => {
  const items = ["F", "M", "W", "M"].map((day) => ({ ...lecture, day }));
  const data = calendar("spring-2027", items);
  expect(data).toContain("BYDAY=MO,WE,FR;COUNT=4");
  expect(data).not.toContain("COLOR:");
  const events = new ICAL.Component(ICAL.parse(data)).getAllSubcomponents("vevent");
  expect(events).toHaveLength(1);
  const iter = new ICAL.Event(events[0]).iterator();
  for (const date of ["13", "15", "18", "20"]) {
    expect(iter.next()?.toString()).toBe("2027-01-" + date + "T09:00:00");
  }
  expect(iter.next()).toBeFalsy();
});

test("different rooms, instructors, sections, times and date windows stay separate", () => {
  const items = [
    lecture,
    ...[
      { room: "Hall B" },
      { faculty: "Alan" },
      { section: "2L" },
      { a: 550 },
      { end: "2027-01-23" },
    ].map((change) => ({ ...lecture, day: "F", ...change })),
  ];
  const events = new ICAL.Component(ICAL.parse(calendar("spring-2027", items))).getAllSubcomponents(
    "vevent",
  );
  expect(events).toHaveLength(items.length);
  expect(new Set(events.map((event) => new ICAL.Event(event).uid)).size).toBe(items.length);
});

test("one-off classes have no recurrence or placeholder details", () => {
  const once = {
    ...lecture,
    end: "2027-01-14",
    faculty: "TBA TBA",
    room: "TBA - cap:20",
    title: "",
  };
  const data = calendar("spring-2027", [
    once,
    { ...lecture, preview: true },
    { ...lecture, a: null },
    { ...lecture, day: "" },
  ]);
  expect(data.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  expect(data).not.toMatch(/RRULE:|LOCATION:|VALARM/);
  const event = new ICAL.Event(
    new ICAL.Component(ICAL.parse(data)).getFirstSubcomponent("vevent")!,
  );
  expect(event.summary).toBe("ANT 110 1L");
  expect(event.description).toBeFalsy();
  expect(event.startDate.toJSDate().toISOString()).toBe("2027-01-14T04:00:00.000Z");
  expect(event.endDate.toJSDate().toISOString()).toBe("2027-01-14T05:00:00.000Z");
});

test("folded UTF-8 text preserves instructor names and strips room capacity", () => {
  const faculty = "Әлия Мұратқызы, София Александрова, Ada Lovelace";
  const data = calendar("spring-2027", [
    { ...lecture, faculty, room: "7E.329 - cap:95" },
    { ...lecture, faculty, day: "T", room: "7E.329" },
  ]);
  expect(data.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75)).toBe(
    true,
  );
  const events = new ICAL.Component(ICAL.parse(data)).getAllSubcomponents("vevent");
  expect(events).toHaveLength(1);
  const event = new ICAL.Event(events[0]);
  expect(event.description).toBe("Instructors: " + faculty);
  expect(event.location).toBe("7E.329");
});

test("breaks and holidays are skipped without shifting later classes", () => {
  const monday = { ...lecture, day: "M", start: "2027-02-22", end: "2027-03-29" };
  const data = calendar("spring-2027", [
    monday,
    { ...monday, start: "2027-03-15", end: "2027-03-15", section: "2L" },
  ]);
  const events = new ICAL.Component(ICAL.parse(data)).getAllSubcomponents("vevent");
  expect(events).toHaveLength(1);
  const iter = new ICAL.Event(events[0]).iterator();
  const seen = [];
  for (let next = iter.next(); next; next = iter.next()) {
    seen.push(next.toString().slice(0, 10));
  }
  expect(seen).toEqual(["2027-02-22", "2027-03-29"]);
  expect(calendar("fall-2027", [monday])).not.toContain("EXDATE");
});
