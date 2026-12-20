import { days, eventColors, eventText } from "@sabaq/shared";
import type { Slot, Meeting, Section } from "@sabaq/shared";
export function eventFill(index: number) {
  const { light, dark } = eventColors[index];
  return `light-dark(${light}, ${dark})`;
}
const opposite = (ink: string) => (ink === "#000" ? "#fff" : "#000");
export function eventStyle(m: Pick<Slot, "color" | "preview">) {
  const { light, dark, name } = eventColors[m.color];
  // Preview text must contrast with the composited fill, including over hour lines.
  const lightText = m.preview ? "#000" : eventText(light);
  const darkText = m.preview
    ? ["Sage", "Flamingo", "Banana"].includes(name)
      ? "#000"
      : "#fff"
    : eventText(dark);
  return {
    "--event-fill": eventFill(m.color),
    "--event-text": `light-dark(${lightText}, ${darkText})`,
    "--event-hover": `light-dark(${opposite(lightText)}, ${opposite(darkText)})`,
    "--preview-opacity": "74%",
  };
}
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
export function roomName(room: string) {
  const [name] = room.trim().split(/\s*-\s*cap:\s*/i);
  if (/^online(?:\/distant)?$/i.test(name)) {
    return "Online";
  }
  return /^tba$/i.test(name) ? "" : name.trim();
}
export function roomLabel(room: string) {
  return roomName(room) || "Room unknown";
}
export const dateRange = (m: Meeting) => (m.start || "?") + " to " + (m.end || "?");
export const enrollment = (m: Meeting) => (m.enrolled ?? "?") + "/" + (m.capacity ?? "?");
export function commonLabel(meetings: Array<Meeting>, label: (meeting: Meeting) => string) {
  const values = new Set(meetings.map(label));
  return values.size === 1 ? values.values().next().value : undefined;
}
export function instructorNames(faculty: string) {
  return faculty
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name && !/^(tba\s*)+$/i.test(name));
}
export function instructorLabel(faculty: string) {
  return instructorNames(faculty).join(", ") || "Instructor unknown";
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
const requirements = ["Prerequisites", "Corequisites", "Antirequisites"];
export const ruleLabel = (index: number) => requirements[index] ?? "Priority " + (index - 2);

export const semesterName = (term: string) =>
  term.replaceAll("-", " ").replace(/^./, (letter) => letter.toUpperCase());
