import { sectionChanges } from "@sabaq/shared/changes";
import type { ChangeKind } from "@sabaq/shared/changes";
import type { Meeting, Section } from "@sabaq/shared";
import { dateRange, grouped, instructorLabel, roomLabel } from "@/lib/format";

const joined = (section: Section, label: (m: Meeting) => string) =>
  [...new Set(section.meetings.map(label))].join(", ") || "None";

const describe: Record<ChangeKind, { label: string; text: (section: Section) => string }> = {
  time: {
    label: "Time",
    text: (s) => [...new Set(grouped(s).map(({ time }) => time))].join(", ") || "No meetings",
  },
  dates: { label: "Dates", text: (s) => joined(s, dateRange) },
  room: { label: "Room", text: (s) => joined(s, (m) => roomLabel(m.room)) },
  instructor: { label: "Instructor", text: (s) => joined(s, (m) => instructorLabel(m.faculty)) },
  seats: { label: "Seats", text: (s) => joined(s, (m) => String(m.capacity ?? "Unknown")) },
};

/** Rows such as "Time: Mon 09:00 to 10:00" before and after, for display. */
export function sectionDiff(before: Section, after: Section) {
  return sectionChanges(before, after).map((kind) => ({
    kind,
    label: describe[kind].label,
    from: describe[kind].text(before),
    to: describe[kind].text(after),
  }));
}
