import { first } from "@sabaq/shared";
import type { Slot } from "@sabaq/shared";
import { clock, dayName, roomLabel } from "@/lib/format";

const escapeText = (s: string) =>
  s
    .replaceAll("\\", String.raw`\\`)
    .replaceAll(",", String.raw`\,`)
    .replaceAll(";", String.raw`\;`)
    .replaceAll(/\r?\n/g, String.raw`\n`);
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
export const eligible = (m: Slot) => !!first(m) && m.a !== null && m.b !== null;
export function calendar(term: string, items: Array<Slot>) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//sabaq//NU planner//EN",
    "BEGIN:VTIMEZONE",
    "TZID:Asia/Almaty",
    "BEGIN:STANDARD",
    "DTSTART:20240301T000000",
    "TZOFFSETFROM:+0600",
    "TZOFFSETTO:+0500",
    "END:STANDARD",
    "END:VTIMEZONE",
  ];
  for (const m of items.filter(eligible)) {
    const date = first(m)!;
    const local = (n: number) => date.replaceAll("-", "") + "T" + clock(n).replace(":", "") + "00";
    const count = 1 + Math.floor((Date.parse(m.end!) - Date.parse(date)) / 604_800_000);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${term}-${m.course}-${m.section}-${local(m.a!)}@sabaq`,
      "DTSTAMP:" + new Date().toISOString().replaceAll(/[-:]/g, "").split(".")[0] + "Z",
      "DTSTART;TZID=Asia/Almaty:" + local(m.a!),
      "DTEND;TZID=Asia/Almaty:" + local(m.b!),
      `RRULE:FREQ=WEEKLY;BYDAY=${dayName(m).slice(0, 2).toUpperCase()};COUNT=${count}`,
      "SUMMARY:" + escapeText("sabaq " + m.label),
      "LOCATION:" + escapeText(roomLabel(m.room)),
      "END:VEVENT",
    );
  }
  return [...lines, "END:VCALENDAR", ""].map(fold).join("\r\n");
}
export function exportIcs(term: string, selected: Array<Slot>, name: string) {
  download(
    "data:text/calendar;charset=utf-8," + encodeURIComponent(calendar(term, selected)),
    name + ".ics",
  );
}

export async function exportPng(element: HTMLElement, name: string) {
  const { toPng } = await import("html-to-image");
  download(await toPng(element, { pixelRatio: 2, backgroundColor: "white" }), name + ".png");
}

function download(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = "sabaq-" + name;
  a.click();
}
