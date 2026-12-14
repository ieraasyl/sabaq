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
        { ...meeting, course: "ANT110", section: "1L", label: "ANT 110", preview: false, color: 0 },
      ]}
    />,
  );
  expect(labels()).toBe(initial);
  expect(view.queryByText("Free")).toBeNull();
});

test("selecting a preview preserves all three event lines", () => {
  const slot = { ...meeting, course: "ANT110", section: "1L", label: "ANT 110 1L", color: 0 };
  const view = render(<Week items={[{ ...slot, preview: true }]} />);
  const lines = () =>
    Array.from(view.container.querySelectorAll(".event > *"), (el) => el.textContent);
  const preview = lines();
  expect(preview).toEqual(["ANT 110 1L", "Ada", "09:00 to 10:00 / Hall, A"]);
  view.rerender(<Week items={[{ ...slot, preview: false }]} />);
  expect(view.container.querySelector(".event.preview")).toBeNull();
  expect(lines()).toEqual(preview);
});

test("previewing an earlier meeting keeps the selected event mounted", () => {
  const slot = {
    ...meeting,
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
