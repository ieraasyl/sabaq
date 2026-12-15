import { expect, test } from "vite-plus/test";
import { render } from "@testing-library/react";
import { Week, gridBounds } from "./weekly-calendar";
import { meeting } from "@/lib/meeting.fixture";
test("the grid keeps term hours before and after selection", () => {
  const late = { ...meeting, a: 1260, b: 1320 };
  const bounds = gridBounds([meeting, late]);
  const view = render(<Week items={[]} bounds={bounds} />);
  const labels = () => view.container.querySelector(".hours")?.textContent;
  const initial = labels();
  expect(initial).toContain("21:00");
  view.rerender(
    <Week
      bounds={bounds}
      items={[
        {
          ...meeting,
          code: "ANT 110",
          course: "ANT110",
          section: "1L",
          label: "ANT 110",
          preview: false,
          color: 0,
        },
      ]}
    />,
  );
  expect(labels()).toBe(initial);
  expect(view.queryByText("Free")).toBeNull();
});

test("selecting a preview preserves enrollment and meeting details", () => {
  const slot = {
    ...meeting,
    code: "ANT 110",
    course: "ANT110",
    section: "1L",
    label: "ANT 110 1L",
    color: 0,
  };
  const view = render(<Week items={[{ ...slot, preview: true }]} />);
  const lines = () =>
    Array.from(view.container.querySelectorAll(".event > *"), (el) => el.textContent);
  const preview = lines();
  const event = view.container.querySelector<HTMLElement>(".event")!;
  expect(event.style.getPropertyValue("--event-fill")).toBe("light-dark(#7986cb, #828bc2)");
  expect(view.getByText(slot.label)).toBeTruthy();
  expect(view.getByText("0/40")).toBeTruthy();
  expect(preview.slice(1)).toEqual(["Ada", "09:00 to 10:00 / Hall, A"]);
  view.rerender(<Week items={[{ ...slot, preview: false }]} />);
  expect(view.container.querySelector(".event.preview")).toBeNull();
  expect(lines()).toEqual(preview);
});

test("previewing an earlier meeting keeps the selected event mounted", () => {
  const slot = {
    ...meeting,
    code: "ANT 110",
    course: "ANT110",
    section: "1L",
    label: "ANT 110 1L",
    color: 0,
    preview: false,
  };
  const view = render(<Week items={[slot]} />);
  const original = view.getByText(slot.label);
  const earlier = { ...slot, section: "2L", label: "ANT 110 2L", a: 480, b: 530, preview: true };
  view.rerender(<Week items={[earlier, slot]} />);
  expect(view.getByText(slot.label)).toBe(original);
});

test("crop rounds outwards, preserves days and expands only during previews", () => {
  const slot = {
    ...meeting,
    a: 615,
    b: 725,
    code: "ANT 110",
    course: "ANT110",
    section: "1L",
    label: "ANT 110",
    preview: false,
    color: 0,
  };
  const preview = { ...slot, section: "2L", a: 480, b: 530, preview: true };
  const bounds = gridBounds([{ ...meeting, day: "S" }]);
  const week = (items: Array<typeof slot>) => <Week crop bounds={bounds} items={items} />;
  const view = render(week([preview]));
  const labels = () => view.container.querySelector(".hours")?.textContent;
  expect(labels()).toContain("18:00");
  view.rerender(week([slot, preview]));
  expect(labels()).toContain("08:00");
  view.rerender(week([slot]));
  expect(labels()).toBe("Time10:0011:0012:00");
  expect(view.container.querySelectorAll(".weekday")).toHaveLength(7);
  view.rerender(<Week items={[slot]} title="Print" />);
  expect(labels()).toContain("18:00");
  expect(view.container.querySelectorAll(".weekday")).toHaveLength(6);
  view.rerender(<Week crop items={[slot]} title="Print" />);
  expect(view.container.querySelectorAll(".weekday")).toHaveLength(6);
  expect(labels()).toBe("Time10:0011:0012:00");
});
