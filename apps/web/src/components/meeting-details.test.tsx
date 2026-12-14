import { expect, test } from "vite-plus/test";
import { render } from "@testing-library/react";
import { meeting } from "@/lib/meeting.fixture";
import { MeetingDetails } from "./meeting-details";

const section = {
  id: "1L",
  component: "L",
  meetings: [
    { ...meeting, day: "F", room: "Online" },
    { ...meeting, day: "W", room: "Online" },
    { ...meeting, day: "M", room: "Orange Hall - cap:450" },
  ],
};

test("hybrid sections show common information once and order locations by weekday", () => {
  const view = render(<MeetingDetails sections={[section]} showDates={false} />);
  expect(view.getByText("Ada")).toBeTruthy();
  expect(view.getByText("0/40")).toBeTruthy();
  const text = view.container.textContent;
  expect(text).toMatch(/Mon 09:00 to 10:00Orange Hall.*Wed, Fri 09:00 to 10:00Online/);
  expect(text).not.toMatch(/450|2027/);
});

test("differences stay with their meeting", () => {
  const special = { ...meeting, faculty: "Grace", start: "2027-02-01", enrolled: 5 };
  const view = render(
    <MeetingDetails
      sections={[{ ...section, meetings: [section.meetings[2], special] }]}
      showDates
    />,
  );
  expect(view.container.textContent).toMatch(
    /Ada.*Mon.*2027-01-11.*0\/40.*Grace.*Thu.*2027-02-01.*5\/40/,
  );
});
