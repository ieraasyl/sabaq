import { expect, test, vi } from "vite-plus/test";
import { act, fireEvent, render } from "@testing-library/react";
import { Sections } from "./section-toolbar";

test("section arrows follow scroll position and disappear when the sections fit", () => {
  let resize!: () => void;
  vi.stubGlobal(
    "ResizeObserver",
    class extends ResizeObserver {
      constructor(update: () => void) {
        super(update);
        resize = update;
      }
    },
  );
  const view = render(
    <Sections
      course={{
        id: "WCS210",
        code: "WCS 210",
        title: "",
        credits: 6,
        us: 3,
        sections: Array.from({ length: 37 }, (_, i) => ({
          id: i + 1 + "L",
          component: "L",
          meetings: [],
        })),
      }}
      ids={[]}
      selected={[]}
      readonly={false}
      show={vi.fn()}
      pick={vi.fn()}
      details={null}
    />,
  );
  const row = view.container.querySelector<HTMLElement>(".overflow-x-auto")!;
  Object.defineProperties(row, {
    clientWidth: { value: 400, writable: true },
    scrollWidth: { value: 1000 },
    scrollBy: { value: vi.fn() },
  });
  const left = () => view.queryByLabelText("Scroll sections left");
  const right = () => view.queryByLabelText("Scroll sections right");
  act(() => resize());
  expect(left()).toBeNull();
  fireEvent.click(right()!);
  expect(row.scrollBy).toHaveBeenCalledWith({ left: 304 });
  fireEvent.scroll(row, { target: { scrollLeft: 304 } });
  expect(left()).toBeTruthy();
  expect(right()).toBeTruthy();
  fireEvent.scroll(row, { target: { scrollLeft: 600 } });
  expect(right()).toBeNull();
  fireEvent.click(left()!);
  expect(row.scrollBy).toHaveBeenCalledWith({ left: -304 });
  Object.assign(row, { clientWidth: 1050, scrollLeft: 0 });
  act(() => resize());
  expect(left()).toBeNull();
  expect(right()).toBeNull();
});
