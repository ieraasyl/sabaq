import { initWasm, Resvg } from "@resvg/resvg-wasm";
import wasm from "@resvg/resvg-wasm/index_bg.wasm";
import font from "@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf";
import { croppedHours, days, layout, slots } from "@sabaq/shared";
import type { Course, Plan } from "@sabaq/shared";

let ready: Promise<void> | undefined;
const clock = (minutes: number) =>
  Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0");

export function scheduleSvg(plan: Plan, catalog: Array<Course>) {
  const items = slots(plan, catalog);
  const hours = croppedHours(items);
  if (!hours) {
    return null;
  }
  const cols = Math.max(5, ...items.map((m) => days.indexOf(m.day) + 1));
  const width = 1080 / cols;
  const scale = 464 / (hours.end - hours.start);
  const y = (minutes: number) => 134 + (minutes / 60 - hours.start) * scale;
  let svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" font-family="Inter" font-weight="600"><rect width="1200" height="630" fill="white"/>';
  function text(
    value: string,
    x: number,
    baseline: number,
    size: number,
    fill = "#172437",
    anchor = "middle",
  ) {
    const safe = value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    svg += `<text x="${x}" y="${baseline}" font-size="${size}" text-anchor="${anchor}" fill="${fill}">${safe}</text>`;
  }
  text("sabaq", 32, 56, 40, "#172437", "start");
  text(plan.term.replaceAll("-", " ").toUpperCase(), 1168, 54, 26, "#44546a", "end");
  for (let hour = hours.start; hour <= hours.end; hour++) {
    const top = y(hour * 60);
    svg += `<path d="M88 ${top}H1168" stroke="#dce3eb"/>`;
    if (scale >= 24 || (hour - hours.start) % 2 === 0) {
      text(clock(hour * 60), 76, top + 6, 17, "#536478", "end");
    }
  }
  for (let i = 0; i < cols; i++) {
    const left = 88 + i * width;
    text(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i], left + width / 2, 114, 22);
    for (const { m, lane, count } of layout(items.filter((item) => item.day === days[i]))) {
      const w = width / count - 6;
      const x = left + (lane * width) / count + 3;
      const top = y(m.a!) + 1;
      const h = Math.max(2, y(m.b!) - top - 1);
      const code = catalog
        .find((c) => c.id === m.course)!
        .code.split("/")[0]
        .trim();
      const size = Math.min(22, Math.floor((w - 8) / (code.length * 0.75)), Math.floor(h * 0.72));
      svg += `<rect x="${x}" y="${top}" width="${w}" height="${h}" rx="6" fill="hsl(${m.color},75%,89%)"/>`;
      if (size < 10) {
        continue;
      }
      const center = top + h / 2;
      const time = clock(m.a!) + " - " + clock(m.b!);
      const showTime = h >= 36 && w >= 123;
      const titleSize = showTime ? Math.min(size, h - 19) : size;
      text(code, x + w / 2, center + titleSize * 0.35 - (showTime ? 8 : 0), titleSize);
      if (showTime) {
        text(time, x + w / 2, center + titleSize / 2 + 6, 14, "#39495b");
      }
    }
  }
  return svg + "</svg>";
}

export async function png(svg: string) {
  ready ??= initWasm(wasm);
  await ready;
  const renderer = new Resvg(svg, {
    font: {
      fontBuffers: [new Uint8Array(font)],
      defaultFontFamily: "Inter",
      loadSystemFonts: false,
    },
  });
  try {
    const image = renderer.render();
    try {
      return new Uint8Array(image.asPng());
    } finally {
      image.free();
    }
  } finally {
    renderer.free();
  }
}
