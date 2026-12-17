import { crc32, inflateSync } from "node:zlib";
import { expect, test } from "vite-plus/test";
import { png } from "./preview";

test("encodes the rendered pixels as a valid PNG", async () => {
  const file = await png(
    '<svg xmlns="http://www.w3.org/2000/svg" width="3" height="2"><rect width="3" height="2" fill="white"/><rect x="1" y="1" width="1" height="1" fill="#123456"/></svg>',
  );
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  expect([...file.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunks: Array<{ type: string; data: Uint8Array }> = [];
  for (let offset = 8; offset < file.length;) {
    const end = offset + 8 + view.getUint32(offset);
    expect(view.getUint32(end)).toBe(crc32(file.subarray(offset + 4, end)));
    chunks.push({
      type: new TextDecoder().decode(file.subarray(offset + 4, offset + 8)),
      data: file.subarray(offset + 8, end),
    });
    offset = end + 4;
  }
  expect(chunks.map((chunk) => chunk.type)).toEqual(["IHDR", "IDAT", "IEND"]);
  expect([...chunks[0].data]).toEqual([0, 0, 0, 3, 0, 0, 0, 2, 8, 6, 0, 0, 0]);
  const rows = [
    [0, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255],
    [0, 255, 255, 255, 255, 0x12, 0x34, 0x56, 255, 255, 255, 255, 255],
  ];
  expect([...inflateSync(chunks[1].data)]).toEqual(rows.flat());
});
