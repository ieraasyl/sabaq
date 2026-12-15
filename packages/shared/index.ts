import { z } from "zod";
const id = z.string().min(1).max(80);
export const snapshot = z.strictObject({
  term: id,
  courses: z.array(z.strictObject({ id, sections: z.array(id).max(20) })).max(50),
});
export type Plan = z.infer<typeof snapshot>;
export const errors = z.enum(["invalid", "expired", "missing", "limited", "large", "server"]);
export type Problem = { code: z.infer<typeof errors>; message: string };
export type Meeting = {
  day: string;
  start: string | null;
  end: string | null;
  a: number | null;
  b: number | null;
  online: boolean;
  faculty: string;
  room: string;
  capacity: number | null;
  enrolled: number | null;
};
export type Section = { id: string; component: string; meetings: Array<Meeting> };
export type Course = {
  id: string;
  code: string;
  title: string;
  credits: number;
  us: number;
  sections: Array<Section>;
};
export type Rule = { page: number; endPage?: number; context: string; fields: Array<string> };
export const days = "MTWRFSU";
const normalize = (s: string) => s.toLowerCase().replaceAll(/\s/g, "");
export function search(c: Course, q: string) {
  return normalize(
    [c.code, c.title, ...c.sections.flatMap((s) => s.meetings.map((m) => m.faculty))].join("|"),
  ).includes(normalize(q));
}
export function choose(plan: Plan, c: Course, s: Section): Plan {
  const group = new Set(c.sections.filter((x) => x.component === s.component).map((x) => x.id));
  return {
    ...plan,
    courses: plan.courses.map((item) => {
      if (item.id !== c.id) {
        return item;
      }
      const others = item.sections.filter((x) => !group.has(x));
      return { ...item, sections: item.sections.includes(s.id) ? others : [...others, s.id] };
    }),
  };
}
export function first(m: Meeting, start = m.start, end = m.end) {
  if (!start || !end || !m.day) {
    return null;
  }
  const date = new Date(start);
  date.setUTCDate(date.getUTCDate() + ((days.indexOf(m.day) + 8 - date.getUTCDay()) % 7));
  const iso = date.toISOString().slice(0, 10);
  return iso <= end ? iso : null;
}
export function overlap(x: Meeting, y: Meeting) {
  if (
    !x.day ||
    x.day !== y.day ||
    x.a === null ||
    y.a === null ||
    x.b === null ||
    y.b === null ||
    !x.start ||
    !y.start ||
    !x.end ||
    !y.end
  ) {
    return false;
  }
  return (
    x.a < y.b &&
    y.a < x.b &&
    !!first(x, x.start > y.start ? x.start : y.start, x.end < y.end ? x.end : y.end)
  );
}
export const lifetime = 90 * 86_400_000;
export type Slot = Meeting & {
  component?: string;
  label: string;
  course: string;
  section: string;
  preview: boolean;
  code: string;
  title: string;
  color: number;
};
export function slots(plan: Plan, catalog: Array<Course>, preview = "") {
  const result: Array<Slot> = [];
  const used: Array<number> = [];
  for (const item of plan.courses) {
    const color = courseColor(item.id, used);
    used.push(color);
    if (used.length === eventColors.length) {
      used.shift();
    }
    const c = catalog.find((x) => x.id === item.id);
    if (!c) {
      continue;
    }
    const code = c.code.split("/")[0].trim();
    for (const s of c.sections) {
      const selected = item.sections.includes(s.id);
      if (selected || preview === c.id + "/" + s.id) {
        for (const m of s.meetings) {
          result.push({
            ...m,
            code,
            title: c.title,
            label: code + " " + s.id,
            course: c.id,
            section: s.id,
            component: s.component,
            preview: !selected,
            color,
          });
        }
      }
    }
  }
  return result;
}
// Google Calendar week view, Modern light theme and dark theme. Tomato is reserved for conflicts.
export const eventColors = [
  { name: "Lavender", light: "#7986cb", dark: "#828bc2" },
  { name: "Sage", light: "#33b679", dark: "#55b080" },
  { name: "Grape", light: "#8e24aa", dark: "#a75aba" },
  { name: "Flamingo", light: "#e67c73", dark: "#d6837a" },
  { name: "Banana", light: "#f6bf26", dark: "#e7ba51" },
  { name: "Tangerine", light: "#f4511e", dark: "#e3683e" },
  { name: "Peacock", light: "#039be5", dark: "#4b99d2" },
  { name: "Blueberry", light: "#3f51b5", dark: "#6e72c3" },
  { name: "Basil", light: "#0b8043", dark: "#489160" },
] as const;

// Select the higher-contrast foreground using WCAG relative luminance.
export function eventText(fill: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const value = Number.parseInt(fill.slice(i, i + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? "#000" : "#fff";
}

const rgb = eventColors.map(({ light }) =>
  [1, 3, 5].map((i) => Number.parseInt(light.slice(i, i + 2), 16)),
);

// Allocate in plan order so appending or previewing leaves existing colors alone.
function courseColor(id: string, used: Array<number>) {
  const start = id
    .split("")
    .reduce((h, ch) => (h * 137 + ch.charCodeAt(0)) % eventColors.length, 0);
  let best = start;
  let widest = -1;
  for (let i = 0; i < eventColors.length; i++) {
    const candidate = (start + i) % eventColors.length;
    const gap = used.reduce((nearest, color) => {
      const distance = rgb[candidate].reduce(
        (sum, value, j) => sum + (value - rgb[color][j]) ** 2,
        0,
      );
      return Math.min(nearest, distance);
    }, Infinity);
    if (gap > widest) {
      best = candidate;
      widest = gap;
    }
  }
  return best;
}
export function croppedHours(items: Array<Slot>) {
  let start = Infinity;
  let end = -Infinity;
  let selected = false;
  for (const m of items) {
    if (!m.day || m.a === null || m.b === null) {
      continue;
    }
    if (!m.preview) {
      selected = true;
    }
    start = Math.min(start, Math.floor(m.a / 60));
    end = Math.max(end, Math.ceil(m.b / 60));
  }
  return selected && end > start ? { start, end } : null;
}

export function layout(items: Array<Slot>) {
  const sorted = items.filter((m) => m.a !== null && m.b !== null).sort((x, y) => x.a! - y.a!);
  const output: Array<{ m: Slot; lane: number; count: number }> = [];
  let ends: Array<number> = [],
    begin = 0;
  for (const m of sorted) {
    if (ends.every((t) => t <= m.a!)) {
      ends = [];
      begin = output.length;
    }
    let lane = ends.findIndex((t) => t <= m.a!);
    if (lane < 0) {
      lane = ends.length;
    }
    ends[lane] = m.b!;
    output.push({ m, lane, count: ends.length });
    for (let i = begin; i < output.length; i++) {
      output[i].count = ends.length;
    }
  }
  return output;
}

export function instructorMatches(c: Course, q: string) {
  const needle = normalize(q);
  return c.sections.filter((s) => s.meetings.some((m) => normalize(m.faculty).includes(needle)));
}
export function conflictsFor(c: Course, s: Section, selected: Array<Slot>) {
  const replaced = new Set(c.sections.filter((x) => x.component === s.component).map((x) => x.id));
  return selected.filter(
    (m) => !(m.course === c.id && replaced.has(m.section)) && s.meetings.some((x) => overlap(x, m)),
  );
}
export { noClasses, scheduled, verificationDelayed } from "./schedule.ts";
