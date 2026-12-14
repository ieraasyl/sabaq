import { expect, test } from "vite-plus/test";
import ICAL from "ical.js";
import { calendar } from "./export";
import { meeting } from "@/lib/meeting.fixture";
test("Thursday recurrence includes final day", () => {
  const data = calendar("spring-2027", [
    { ...meeting, label: "ANT 110 1L", section: "1L", course: "ANT110", preview: false, color: 0 },
  ]);
  const event = new ICAL.Event(
    new ICAL.Component(ICAL.parse(data)).getFirstSubcomponent("vevent")!,
  );
  const iter = event.iterator();
  expect(iter.next()?.toString()).toBe("2027-01-14T09:00:00");
  for (let i = 0; i < 13; i++) {
    iter.next();
  }
  expect(iter.next()?.toString()).toBe("2027-04-22T09:00:00");
  expect(iter.next()).toBeFalsy();
  expect(event.location).toBe("Hall, A");
});
