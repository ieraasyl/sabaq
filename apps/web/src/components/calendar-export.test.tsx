import { expect, test, vi } from "vite-plus/test";
import { fireEvent, render } from "@testing-library/react";
import { meeting } from "@/lib/meeting.fixture";
import { CalendarExport } from "./calendar-export";

const slot = {
  ...meeting,
  label: "ANT 110 (1L)",
  section: "1L",
  code: "ANT 110",
  course: "ANT110",
  preview: false,
  color: 0,
};
const props = { name: "Spring", term: "spring-2027", missing: ["CS 101"], close: vi.fn() };

test("reviews scheduled classes and guides the user to import after download", async () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  try {
    const view = render(<CalendarExport {...props} selected={[slot]} />);
    expect(await view.findByText("1 course, 1 meeting per week")).toBeTruthy();
    expect(view.getByText("Jan 14 to Apr 22, 2027")).toBeTruthy();
    expect(view.getByText(/CS 101/)).toBeTruthy();
    expect(view.getByText("10 minutes before")).toBeTruthy();
    fireEvent.click(view.getByText("Download calendar (.ics)"));
    expect(click).toHaveBeenCalledOnce();
    const file = click.mock.contexts[0] as HTMLAnchorElement;
    expect(file.download).toBe("sabaq-Spring.ics");
    expect(decodeURIComponent(file.href)).toContain("RRULE:FREQ=WEEKLY;BYDAY=TH;COUNT=15");
    expect(decodeURIComponent(file.href)).toContain("TRIGGER:-PT10M");
    expect(decodeURIComponent(file.href)).not.toContain("CS 101");
    expect(view.getByText("Spring 2027")).toBeTruthy();
    expect(view.getByText("Lavender")).toBeTruthy();
    expect(view.getByText("ANT 110")).toBeTruthy();
    expect(view.getByText("Calendar downloaded").getAttribute("role")).toBe("status");
    expect(view.queryByText("sabaq-Spring.ics")).toBeNull();
    expect(view.getByText("Open import settings").getAttribute("href")).toBe(
      "https://calendar.google.com/calendar/r/settings/export",
    );
    fireEvent.click(view.getByText("Download again"));
    expect(click).toHaveBeenCalledTimes(2);
    view.unmount();
  } finally {
    click.mockRestore();
  }
});

test("no file is offered when all meetings lack times", async () => {
  const view = render(<CalendarExport {...props} selected={[{ ...slot, a: null }]} />);
  expect(await view.findByText(/Select a section/)).toBeTruthy();
  expect(view.queryByText("Download calendar (.ics)")).toBeNull();
  view.unmount();
});

test("counts meetings across grouped weekdays and locations once per course", async () => {
  const selected = Array.from({ length: 5 }, (_, i) =>
    ["M", "W", "F"].map((day) => ({
      ...slot,
      day,
      course: String(i),
      room: i === 0 && day === "M" ? "Hall B" : slot.room,
      end: "2027-04-23",
    })),
  ).flat();
  const view = render(<CalendarExport {...props} selected={selected} />);
  expect(await view.findByText("5 courses, 15 meetings per week")).toBeTruthy();
  expect(view.getByText("Jan 11 to Apr 23, 2027")).toBeTruthy();
  view.rerender(
    <CalendarExport {...props} selected={[slot, { ...slot, day: "M", end: "2027-01-11" }]} />,
  );
  expect(await view.findByText("1 course, up to 2 meetings per week")).toBeTruthy();
  view.unmount();
});

test("course list offers scrolling only when rows overflow", async () => {
  const view = render(<CalendarExport {...props} selected={[slot]} />);
  const list = await view.findByLabelText("Scheduled meetings");
  expect(view.queryByText("Show more")).toBeNull();
  const scrollTo = vi.fn();
  Object.defineProperties(list, {
    clientHeight: { value: 160 },
    scrollHeight: { value: 360 },
    scrollTo: { value: scrollTo },
  });
  fireEvent.scroll(list);
  fireEvent.click(view.getByText("Show more"));
  expect(scrollTo).toHaveBeenCalledWith({ top: 136 });
  fireEvent.scroll(list, { target: { scrollTop: 200 } });
  expect(view.queryByText("Show more")).toBeNull();
  fireEvent.click(view.getByText("Back to top"));
  expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
});

test("lists classes that fall only on holidays as excluded", async () => {
  const view = render(
    <CalendarExport
      {...props}
      selected={[
        slot,
        {
          ...slot,
          section: "2L",
          label: "ANT 110 2L",
          day: "M",
          start: "2027-03-15",
          end: "2027-03-15",
        },
      ]}
    />,
  );
  expect(await view.findByText(/ANT 110 2L\. These meetings/)).toBeTruthy();
});

test("shows the room for every meeting", async () => {
  const view = render(
    <CalendarExport
      {...props}
      selected={[
        { ...slot, room: "Orange Hall" },
        { ...slot, day: "W", room: "Online" },
        { ...slot, section: "2L", label: "ANT 110 2L", day: "F", room: "7E.220" },
      ]}
    />,
  );
  expect(await view.findByText("Orange Hall")).toBeTruthy();
  expect(view.getByText("Online")).toBeTruthy();
  expect(view.getByText("7E.220")).toBeTruthy();
});
