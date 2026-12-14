import { expect, test } from "vite-plus/test";
import { roomLabel, instructorLabel, meetingTime } from "./format";
import { meeting } from "@/lib/meeting.fixture";
test("meeting labels distinguish room capacity, online classes and missing instructors", () => {
  expect(roomLabel("7E.429 - cap:90")).toBe("7E.429");
  expect(roomLabel("online - cap:0")).toBe("Online");
  expect(instructorLabel("TBA TBA")).toBe("Instructor unknown");
  expect(meetingTime({ ...meeting, online: true, a: null, b: null })).toBe(
    "Online, no scheduled time",
  );
});
