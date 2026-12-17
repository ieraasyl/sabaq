import { crc32, deflateSync } from "node:zlib";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import wasm from "@resvg/resvg-wasm/index_bg.wasm";
import font from "@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf";
import { eventText, eventColors, croppedHours, days, layout, slots } from "@sabaq/shared";
import type { Course, Plan } from "@sabaq/shared";

let ready: Promise<void> | undefined;
const clock = (minutes: number) =>
  String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");

export function scheduleSvg(plan: Plan, catalog: Array<Course>) {
  const items = slots(plan, catalog);
  const hours = croppedHours(items);
  if (!hours) {
    return null;
  }
  const cols = Math.max(5, ...items.map((m) => days.indexOf(m.day) + 1));
  const gridLeft = 112;
  const timeCenter = (32 + gridLeft) / 2;
  const width = (1168 - gridLeft) / cols;
  const scale = 464 / (hours.end - hours.start);
  const y = (minutes: number) => 134 + (minutes / 60 - hours.start) * scale;
  let svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" font-family="Inter" font-weight="600"><rect width="1200" height="630" fill="white"/>';
  function text(
    value: string,
    x: number,
    baseline: number,
    size: number,
    fill = "#141414",
    anchor = "middle",
  ) {
    const safe = value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    svg += `<text x="${x}" y="${baseline}" font-size="${size}" text-anchor="${anchor}" fill="${fill}">${safe}</text>`;
  }
  svg +=
    '<g transform="translate(29 21) scale(1.6)" fill="none" stroke="#141414" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 2v3M16 2v3M3 9h18M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01M16 17h.01"/></g>';
  svg += '<rect x="32" y="80" width="1136" height="54" fill="#f5f5f5"/>';
  text("Time", timeCenter, 114, 19);
  text("sabaq", 80, 54, 38, "#141414", "start");
  text(
    plan.term.replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase()),
    1168,
    54,
    26,
    "#525252",
    "end",
  );
  for (let hour = hours.start; hour <= hours.end; hour++) {
    const top = y(hour * 60);
    svg += `<path d="M32 ${top}H1168" stroke="#e5e5e5"/>`;
    if (hour < hours.end && (scale >= 24 || (hour - hours.start) % 2 === 0)) {
      text(clock(hour * 60), timeCenter, top + Math.min(22, scale - 3), 16, "#525252");
    }
  }
  for (let i = 0; i <= cols; i++) {
    svg += `<path d="M${gridLeft + i * width} 80V598" stroke="#e5e5e5"/>`;
  }
  for (let i = 0; i < cols; i++) {
    const left = gridLeft + i * width;
    text(
      ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][i],
      left + width / 2,
      114,
      19,
    );
    for (const { m, lane, count } of layout(items.filter((item) => item.day === days[i]))) {
      const w = width / count - 6;
      const x = left + (lane * width) / count + 3;
      const top = y(m.a!) + 1;
      const h = Math.max(2, y(m.b!) - top - 1);
      const { light: fill } = eventColors[m.color];
      const ink = eventText(fill);
      const code = m.label.trim();
      const size = Math.min(18, Math.floor((w - 16) / (code.length * 0.75)), Math.floor(h * 0.72));
      svg += `<rect x="${x}" y="${top}" width="${w}" height="${h}" rx="5" fill="${fill}"/>`;
      if (size < 10) {
        continue;
      }
      const center = top + h / 2;
      const showTime = h >= 38 && w >= 132;
      text(code, x + 8, center + size * 0.35 - (showTime ? 8 : 0), size, ink, "start");
      if (showTime) {
        text(clock(m.a!) + " to " + clock(m.b!), x + 8, center + 13, 14, ink, "start");
      }
    }
  }
  return svg + "</svg>";
}

// Native zlib takes a fraction of the CPU of the encoder inside resvg.
function encode(pixels: Uint8Array, width: number, height: number) {
  const stride = width * 4;
  const rows = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    // Each row starts with filter type 0.
    rows.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const header = new Uint8Array(13);
  const size = new DataView(header.buffer);
  size.setUint32(0, width);
  size.setUint32(4, height);
  // 8 bits per channel, RGBA.
  header.set([8, 6], 8);
  const chunks = [
    { type: "IHDR", data: header },
    { type: "IDAT", data: deflateSync(rows, { level: 3 }) },
    { type: "IEND", data: new Uint8Array() },
  ];
  const file = new Uint8Array(chunks.reduce((total, { data }) => total + data.length + 12, 8));
  const view = new DataView(file.buffer);
  file.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let offset = 8;
  for (const { type, data } of chunks) {
    const end = offset + 8 + data.length;
    view.setUint32(offset, data.length);
    file.set(new TextEncoder().encode(type), offset + 4);
    file.set(data, offset + 8);
    view.setUint32(end, crc32(file.subarray(offset + 4, end)));
    offset = end + 4;
  }
  return file;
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
      // The white background makes every pixel opaque, so premultiplied alpha needs no conversion.
      return encode(image.pixels, image.width, image.height);
    } finally {
      image.free();
    }
  } finally {
    renderer.free();
  }
}
