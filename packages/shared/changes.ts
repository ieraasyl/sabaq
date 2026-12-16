import { z } from "zod";
import type { Course, Meeting, Section } from "./index.ts";

const meeting = z.object({
  day: z.string(),
  start: z.string().nullable(),
  end: z.string().nullable(),
  a: z.number().nullable(),
  b: z.number().nullable(),
  online: z.boolean(),
  faculty: z.string(),
  room: z.string(),
  capacity: z.number().nullable(),
  enrolled: z.number().nullable(),
});
export const section = z.object({
  id: z.string(),
  component: z.string(),
  meetings: z.array(meeting),
});
const side = z.object({
  code: z.string(),
  title: z.string(),
  us: z.number(),
  credits: z.number(),
  /** Requirement and priority fields, present only when they changed. */
  rules: z.array(z.string()).optional(),
  /** Only the sections that changed. */
  sections: z.array(section),
});
/** One changed course, written by apps/catalog. A missing side means added or removed. */
export const courseChange = z.object({ before: side.nullable(), after: side.nullable() });
export type CourseChange = z.infer<typeof courseChange> & { id: string };
export type CatalogUpdate = {
  version: string;
  previous: string;
  /** When the registrar printed the reports. */
  stamp: string;
  published: string;
  courses: Array<CourseChange>;
};

/** Whether two catalogs differ only in how many students have enrolled. */
export function sameClasses(a: Array<Course>, b: Array<Course>) {
  const [x, y] = [a, b].map((catalog) =>
    JSON.stringify(catalog, (key, value: unknown) => (key === "enrolled" ? undefined : value)),
  );
  return x === y;
}

export type ChangeKind = "time" | "dates" | "room" | "instructor" | "seats";

type Facet = (m: Meeting) => Array<string | number | boolean | null>;
const when: Facet = (m) => [m.day, m.a, m.b, m.online];
const facets: Array<[ChangeKind, Facet]> = [
  ["time", when],
  ["dates", (m) => [m.start, m.end]],
  ["room", (m) => [m.room.replace(/\s*-\s*cap:.*$/i, "").trim()]],
  ["instructor", (m) => [m.faculty.trim()]],
  ["seats", (m) => [m.capacity]],
];

/** Lists what changed for students. Enrollment and room capacity are ignored. */
export function sectionChanges(before: Section, after: Section): Array<ChangeKind> {
  const differs = (value: Facet) => {
    const [x, y] = [before, after].map((s) =>
      JSON.stringify([...new Set(s.meetings.map((m) => JSON.stringify(value(m))))].sort()),
    );
    return x !== y;
  };
  const moved = differs(when);
  // Meetings have no IDs. Pair the other facets with times only while the times still match.
  return facets.flatMap(([kind, value]) =>
    differs(moved ? value : (m) => [...when(m), ...value(m)]) ? [kind] : [],
  );
}
