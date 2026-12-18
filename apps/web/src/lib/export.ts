import { days, first, noClasses } from "@sabaq/shared";
import type { Slot } from "@sabaq/shared";
import { clock, dayName, instructorNames, roomName } from "@/lib/format";

const escapeText = (s: string) =>
  s
    .replaceAll("\\", String.raw`\\`)
    .replaceAll(",", String.raw`\,`)
    .replaceAll(";", String.raw`\;`)
    .replaceAll(/\r\n?|\n/g, String.raw`\n`);
function fold(line: string) {
  let out = "",
    size = 0;
  for (const ch of line) {
    const bytes = new TextEncoder().encode(ch).length;
    if (size + bytes > 75) {
      out += "\r\n ";
      size = 1;
    }
    out += ch;
    size += bytes;
  }
  return out;
}
const eligible = (m: Slot) =>
  !m.preview &&
  m.day.length === 1 &&
  days.includes(m.day) &&
  !!first(m) &&
  m.a !== null &&
  m.b !== null &&
  m.a < m.b;

function details(m: Slot) {
  const instructors = instructorNames(m.faculty);
  return {
    // Calendar grids show only the summary, so it carries the course title.
    summary: [m.label.trim(), m.title.trim()].filter(Boolean).join(": "),
    location: roomName(m.room),
    description: instructors.length
      ? (instructors.length === 1 ? "Instructor: " : "Instructors: ") + instructors.join(", ")
      : "",
  };
}

function occurrences(m: Slot) {
  const date = first(m)!;
  const count = 1 + Math.floor((Date.parse(m.end!) - Date.parse(date)) / 604_800_000);
  return { date, count, last: new Date(Date.parse(date) + (count - 1) * 604_800_000) };
}
// Matching date windows let a single weekly rule cover every included weekday.
function calendarSeries(term: string, items: Array<Slot>, excluded = new Set<string>()) {
  const groups = new Map<string, Map<string, Slot>>();
  for (const m of items) {
    if (!eligible(m)) {
      if (!m.preview) {
        excluded.add(m.label);
      }
      continue;
    }
    const key = JSON.stringify([m.course, m.section, m.start, m.end, m.a, m.b, details(m)]);
    const group = groups.get(key) ?? new Map<string, Slot>();
    group.set(m.day, m);
    groups.set(key, group);
  }
  return Array.from(groups, ([key, group]) => {
    const weekdays = [...group.values()].sort((a, b) => days.indexOf(a.day) - days.indexOf(b.day));
    const dates = weekdays.map(occurrences);
    const skipped = dates
      .flatMap((d) =>
        Array.from({ length: d.count }, (_, week) =>
          new Date(Date.parse(d.date) + week * 604_800_000).toISOString().slice(0, 10),
        ),
      )
      .filter((day) => noClasses(term, day))
      .sort();
    return {
      key,
      meeting: weekdays[0],
      ...details(weekdays[0]),
      weekdays: weekdays.map(dayName),
      date: dates.map((d) => d.date).sort()[0],
      last: Math.max(...dates.map((d) => d.last.getTime())),
      dates,
      count: dates.reduce((sum, d) => sum + d.count, 0),
      skipped,
    };
  }).filter((series) => {
    // Classes that meet only on breaks or holidays have nothing to export.
    if (series.skipped.length === series.count) {
      excluded.add(series.meeting.label);
      return false;
    }
    return true;
  });
}

export function prepareCalendar(
  term: string,
  name: string,
  selected: Array<Slot>,
  missing: Array<string>,
) {
  const excluded = new Set(missing);
  const series = calendarSeries(term, selected, excluded);
  const filename = "sabaq-" + name + ".ics";
  // Count actual Monday-to-Sunday weeks, including partial weeks and gaps.
  const weeks = new Map<number, number>();
  for (const { dates } of series) {
    for (const { date, count } of dates) {
      const firstWeek = Math.floor((Date.parse(date) - Date.UTC(1970, 0, 5)) / 604_800_000);
      for (let week = firstWeek; week < firstWeek + count; week++) {
        weeks.set(week, (weeks.get(week) ?? 0) + 1);
      }
    }
  }
  const peak = Math.max(0, ...weeks.values());
  const varies =
    weeks.size !== Math.max(...weeks.keys()) - Math.min(...weeks.keys()) + 1 ||
    [...weeks.values()].some((count) => count !== peak);
  return {
    filename,
    omitted: [...excluded],
    series,
    courses: [...new Map(series.map(({ meeting }) => [meeting.course, meeting])).values()],
    semester: semesterName(term),
    peak,
    varies,
    start: Math.min(...series.map((m) => Date.parse(m.date))),
    end: Math.max(...series.map((m) => m.last)),
    download: (reminder: number | null) =>
      download(
        "data:text/calendar;charset=utf-8," + encodeURIComponent(serialize(term, series, reminder)),
        filename,
      ),
  };
}

const semesterName = (term: string) =>
  term.replaceAll("-", " ").replace(/^./, (letter) => letter.toUpperCase());

export function calendar(term: string, items: Array<Slot>, reminder: number | null = null) {
  return serialize(term, calendarSeries(term, items), reminder);
}

const at = (day: string, n: number) =>
  day.replaceAll("-", "") + "T" + clock(n).replace(":", "") + "00";

function serialize(
  term: string,
  series: ReturnType<typeof calendarSeries>,
  reminder: number | null,
) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//sabaq//NU planner//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:" + escapeText(semesterName(term)),
    "X-WR-TIMEZONE:Asia/Almaty",
    "BEGIN:VTIMEZONE",
    "TZID:Asia/Almaty",
    "BEGIN:STANDARD",
    "DTSTART:20240301T000000",
    "TZOFFSETFROM:+0600",
    "TZOFFSETTO:+0500",
    "END:STANDARD",
    "END:VTIMEZONE",
  ];
  const uidCounts = new Map<string, number>();
  const stamp = new Date().toISOString().replaceAll(/[-:]/g, "").split(".")[0] + "Z";
  for (const {
    meeting: m,
    weekdays,
    date,
    count,
    skipped,
    summary,
    location,
    description,
  } of series) {
    const byDay = weekdays.map((day) => day.slice(0, 2).toUpperCase()).join(",");
    const local = (n: number) => at(date, n);
    const base = `${term}-${m.course}-${m.section}-${local(m.a!)}`;
    const index = uidCounts.get(base) ?? 0;
    uidCounts.set(base, index + 1);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${base}${index ? "-" + index : ""}@sabaq`,
      "DTSTAMP:" + stamp,
      "DTSTART;TZID=Asia/Almaty:" + local(m.a!),
      "DTEND;TZID=Asia/Almaty:" + local(m.b!),
      ...(count > 1 ? [`RRULE:FREQ=WEEKLY;BYDAY=${byDay};COUNT=${count}`] : []),
      ...(skipped.length
        ? ["EXDATE;TZID=Asia/Almaty:" + skipped.map((day) => at(day, m.a!)).join(",")]
        : []),
      "SUMMARY:" + escapeText(summary),
      ...(location ? ["LOCATION:" + escapeText(location)] : []),
      ...(description ? ["DESCRIPTION:" + escapeText(description)] : []),
      ...(reminder === null
        ? []
        : [
            "BEGIN:VALARM",
            "ACTION:DISPLAY",
            "DESCRIPTION:" + escapeText(summary),
            `TRIGGER:-PT${reminder}M`,
            "END:VALARM",
          ]),
      "END:VEVENT",
    );
  }
  return [...lines, "END:VCALENDAR", ""].map(fold).join("\r\n");
}
export async function exportPng(element: HTMLElement, name: string) {
  const { toPng } = await import("html-to-image");
  download(
    await toPng(element, { pixelRatio: 2, backgroundColor: "white" }),
    "sabaq-" + name + ".png",
  );
}

function download(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
}
