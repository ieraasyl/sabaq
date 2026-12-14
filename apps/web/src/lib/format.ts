import { days } from "@sabaq/shared";
import type { Slot, Meeting, Section } from "@sabaq/shared";
export const clock = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
export const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
export const dayName = (m: Slot | { day: string }) => weekdays[days.indexOf(m.day)] || "No day";
export function roomLabel(room: string) {
  const [name] = room.split(/\s*-\s*cap:\s*/i);
  if (/^online(?:\/distant)?$/i.test(name)) {
    return "Online";
  }
  return name.trim() || "Room unknown";
}
export const dateRange = (m: Meeting) => (m.start || "?") + " to " + (m.end || "?");
export const enrollment = (m: Meeting) => (m.enrolled ?? "?") + "/" + (m.capacity ?? "?");
export function commonLabel(meetings: Array<Meeting>, label: (meeting: Meeting) => string) {
  const values = new Set(meetings.map(label));
  return values.size === 1 ? values.values().next().value : undefined;
}
export function instructorLabel(faculty: string) {
  return !faculty.trim() || /^(tba\s*)+$/i.test(faculty) ? "Instructor unknown" : faculty;
}
export function meetingTime(m: Meeting) {
  if (m.online) {
    return "Online, no scheduled time";
  }
  if (m.a === null || m.b === null) {
    return "Time unknown";
  }
  return clock(m.a) + " to " + clock(m.b);
}
const dayOrder = (m: Meeting) =>
  m.day && days.includes(m.day) ? days.indexOf(m.day) : days.length;
export function grouped(section: Section) {
  const groups = new Map<string, { meeting: Meeting; names: Array<string> }>();
  const ordered = section.meetings.toSorted(
    (a, b) => dayOrder(a) - dayOrder(b) || (a.a ?? 1440) - (b.a ?? 1440),
  );
  for (const { day, ...rest } of ordered) {
    const key = JSON.stringify(rest);
    const group = groups.get(key) ?? { meeting: { day, ...rest }, names: [] as Array<string> };
    if (day && !group.names.includes(day)) {
      group.names.push(day);
    }
    groups.set(key, group);
  }
  return [...groups.values()].map(({ meeting: m, names }) => {
    const when = names.map((day) => dayName({ day }).slice(0, 3)).join(", ");
    return {
      m,
      time: m.online ? meetingTime(m) : (when || "Day unknown") + " " + meetingTime(m),
    };
  });
}
export const componentLabels = new Map(
  Object.entries({
    L: "Lecture",
    Lb: "Lab",
    R: "Recitation",
    T: "Tutorial",
    S: "Seminar",
  }),
);
