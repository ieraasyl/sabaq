import { expect, test } from "vite-plus/test";
import { eventColors } from "@sabaq/shared";
import { eventStyle, roomLabel, instructorLabel, meetingTime } from "./format";
import { meeting } from "@/lib/meeting.fixture";
test("meeting labels distinguish room capacity, online classes and missing instructors", () => {
  expect(roomLabel("7E.429 - cap:90")).toBe("7E.429");
  expect(roomLabel("online - cap:0")).toBe("Online");
  expect(instructorLabel("TBA TBA")).toBe("Instructor unknown");
  expect(meetingTime({ ...meeting, online: true, a: null, b: null })).toBe(
    "Online, no scheduled time",
  );
});

test("meeting labels omit placeholder names and normalize rooms", () => {
  expect(instructorLabel("Ada, TBA TBA, Grace")).toBe("Ada, Grace");
  expect(roomLabel("TBA - cap:20")).toBe("Room unknown");
  expect(roomLabel(" Online/Distant ")).toBe("Online");
});

test("course text meets 4.5:1 over the grid and hour lines, including on hover", () => {
  for (const [color, palette] of eventColors.entries()) {
    for (const preview of [false, true]) {
      const style = eventStyle({ color, preview });
      for (const theme of ["light", "dark"] as const) {
        const light = theme === "light";
        const ink = style["--event-text"].match(/#\w+/g)![light ? 0 : 1];
        const target = style["--event-hover"].match(/#\w+/g)![light ? 0 : 1];
        const alpha = preview ? Number.parseInt(style["--preview-opacity"], 10) / 100 : 1;
        const fill = [1, 3, 5].map((i) => Number.parseInt(palette[theme].slice(i, i + 2), 16));
        for (const background of light ? [255, 229] : [15, 39]) {
          const contrast = (hover: number) => {
            const channels = fill.map((value) => {
              const mixed = value * (1 - hover) + (target === "#fff" ? 255 : 0) * hover;
              const c = Math.round(mixed * alpha + background * (1 - alpha)) / 255;
              return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
            });
            const y = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2] + 0.05;
            return ink === "#fff" ? 1.05 / y : y / 0.05;
          };
          const context = `${palette.name} ${theme} preview=${preview} background=${background}`;
          expect(contrast(0), context).toBeGreaterThanOrEqual(4.5);
          expect(contrast(0.14), context).toBeGreaterThan(contrast(0));
        }
      }
    }
  }
});
