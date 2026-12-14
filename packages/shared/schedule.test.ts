import { expect, test } from "vite-plus/test";
import { latestSlot, scheduled, schedule, verificationDelayed } from "./schedule.ts";

const local = (time: string) => Date.parse(time + ":00+05:00");

test("Almaty sync slots follow planning, priority registration and closure", () => {
  const slots = (date: string) =>
    Array.from({ length: 24 }, (_, i) => i).filter((h) =>
      scheduled(local(date + "T" + String(h).padStart(2, "0") + ":37")),
    );
  expect(slots("2026-12-14")).toEqual([0, 6, 12, 18]);
  expect(slots("2026-12-15")).toHaveLength(24);
  expect(slots("2026-12-24")).toHaveLength(24);
  expect(slots("2026-12-25")).toEqual([0, 6, 12, 18]);
  expect(slots("2027-01-22")).toEqual([0, 6, 12]);
  expect(slots("2027-01-23")).toEqual([6]);
  expect(latestSlot(local("2026-12-22T10:04"))).toBe(local("2026-12-22T09:37"));
});

test.each([
  ["2026-12-14T00:40", "2026-12-14T18"],
  ["2026-12-15T00:40", "2026-12-15T03"],
  ["2026-12-24T22:40", "2026-12-25T06"],
  ["2027-01-22T06:40", "2027-01-24T06"],
  ["2027-01-23T06:40", "2027-01-26T06"],
])("warn only after three missed slots and grace since %s", (last, third) => {
  const deadline = local(third + ":52");
  const stamp = new Date(local(last)).toISOString();
  expect(verificationDelayed(schedule.term, stamp, deadline - 1)).toBe(false);
  expect(verificationDelayed(schedule.term, stamp, deadline)).toBe(true);
  expect(verificationDelayed(schedule.term, new Date(deadline).toISOString(), deadline)).toBe(
    false,
  );
  expect(verificationDelayed("old", stamp, deadline)).toBe(false);
});
