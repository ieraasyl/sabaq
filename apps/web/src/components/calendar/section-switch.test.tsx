import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { choose, slots } from "@sabaq/shared";
import type { Course, Meeting, Plan, Section } from "@sabaq/shared";
import { meeting } from "@/lib/meeting.fixture";
import { Week } from "../weekly-calendar";

const at = (day: string, a: number, b = a + 60): Meeting => ({ ...meeting, day, a, b });
const section = (id: string, ...meetings: Array<Meeting>): Section => ({
  id,
  component: "L",
  meetings,
});
const course = (id: string, ...sections: Array<Section>): Course => ({
  id,
  code: id,
  title: id,
  credits: 6,
  us: 3,
  sections,
});
const math = course(
  "MATH",
  section("1L", at("M", 600), at("W", 600)),
  section("2L", at("T", 720), at("R", 720)),
  section("3L", at("F", 840)),
  section("4L", at("F", 840)),
  section("5L", at("M", 600)),
  section("6L", at("S", 1260)),
);
const art = course("ART", section("1L", at("R", 720)));
const catalog = [math, art];
const initial: Plan = {
  term: "T",
  courses: [
    { id: "MATH", sections: ["1L"] },
    { id: "ART", sections: ["1L"] },
  ],
};

const open = vi.fn();
const replace = vi.fn();
function Planner({ crop = false, preview = "" }) {
  const [plan, setPlan] = useState(initial);
  return (
    <Week
      crop={crop}
      items={slots(plan, catalog, preview)}
      open={open}
      switcher={{
        plan,
        catalog,
        replace(c, s) {
          replace(c.id, s.id);
          setPlan(choose(plan, c, s));
        },
      }}
    />
  );
}

let under: () => Array<Element>;
const elementsFromPoint = Object.getOwnPropertyDescriptor(document, "elementsFromPoint");
beforeEach(() => {
  under = () => [];
  document.elementsFromPoint = () => under();
});
afterEach(() => {
  if (elementsFromPoint) {
    Object.defineProperty(document, "elementsFromPoint", elementsFromPoint);
  } else {
    Reflect.deleteProperty(document, "elementsFromPoint");
  }
});

const grid = () => document.querySelector<HTMLElement>(".gridweek")!;
const hours = () => document.querySelector(".hours")!.textContent;
const targets = () => Array.from(document.querySelectorAll<HTMLElement>(".section-target"));
const target = (id: string) => targets().filter((el) => el.textContent.includes(id));
const event = (label = "MATH 1L") => screen.getAllByText(label)[0].closest("button")!;
const change = (label = "MATH 1L") =>
  screen.getAllByRole("button", { name: "Change section for " + label });
const held = () => document.querySelector<HTMLElement>("[data-drag-preview]");
const options = () =>
  within(screen.getByRole("dialog"))
    .getAllByRole("button")
    .flatMap((el) => el.querySelector("strong")?.textContent ?? []);
const pointer = { pointerId: 1, button: 0, buttons: 1, pointerType: "mouse", isPrimary: true };

function start(el: HTMLElement = event(), init = {}) {
  el.focus();
  fireEvent.pointerDown(el, { ...pointer, ...init, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(el, { ...pointer, ...init, clientX: 50, clientY: 50 });
}
function drop(...elements: Array<Element>) {
  under = () => elements;
  const el = document.activeElement!;
  fireEvent.pointerUp(el, { ...pointer, buttons: 0, clientX: 60, clientY: 60 });
  fireEvent.click(el);
}

test("clicking an event opens it without changing the section", () => {
  render(<Planner />);
  const el = event();
  fireEvent.pointerDown(el, { ...pointer, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(el, { ...pointer, clientX: 11, clientY: 10 });
  expect(grid().dataset.switching).toBe("false");
  fireEvent.pointerUp(el, { ...pointer, buttons: 0, clientX: 11, clientY: 10 });
  fireEvent.click(el);
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ course: "MATH", section: "1L" }));
  expect(replace).not.toHaveBeenCalled();
});

test("only selected meetings with alternatives can change section", () => {
  const view = render(<Planner preview="MATH/2L" />);
  expect(change()).toHaveLength(2);
  expect(screen.queryByRole("button", { name: "Change section for ART 1L" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Change section for MATH 2L" })).toBeNull();
  view.rerender(<Week items={slots(initial, catalog)} open={open} />);
  expect(document.querySelector(".change-section")).toBeNull();
  start();
  expect(targets()).toHaveLength(0);
});

test("dropping on either meeting replaces the whole section and keeps focus nearby", () => {
  for (const index of [0, 1]) {
    const view = render(<Planner />);
    start();
    expect(target("2L")).toHaveLength(2);
    drop(target("2L")[index]);
    expect(replace).toHaveBeenLastCalledWith("MATH", "2L");
    expect(open).not.toHaveBeenCalled();
    expect(change("MATH 2L")).toHaveLength(2);
    expect(screen.queryByText("MATH 1L")).toBeNull();
    expect(document.activeElement).toBe(change("MATH 2L")[0]);
    expect(targets()).toHaveLength(0);
    view.unmount();
  }
  expect(replace).toHaveBeenCalledTimes(2);
});

test("hovering a target highlights every meeting of its section", async () => {
  render(<Planner />);
  start();
  under = () => [target("2L")[0]];
  fireEvent.pointerMove(event(), { ...pointer, clientX: 70, clientY: 70 });
  await waitFor(() =>
    expect(targets().filter((el) => el.dataset.active === "true")).toEqual(target("2L")),
  );
});

test("sections at the same time ask which one to use", async () => {
  render(<Planner />);
  start();
  expect(target("3L")).toEqual(target("4L"));
  drop(target("3L")[0]);
  expect(replace).not.toHaveBeenCalled();
  expect(options()).toEqual(["3L", "4L"]);
  await userEvent.click(screen.getByRole("button", { name: /^4L/ }));
  expect(replace).toHaveBeenCalledExactlyOnceWith("MATH", "4L");
});

test("releasing over the current meeting never replaces it silently", () => {
  render(<Planner />);
  start();
  drop(document.querySelector("[data-origin]")!);
  expect(screen.queryByRole("dialog")).toBeNull();
  start();
  drop(target("5L")[0], document.querySelector("[data-origin]")!);
  expect(replace).not.toHaveBeenCalled();
  expect(options()).toEqual(["5L"]);
});

test("Escape, a lost pointer and an empty drop all cancel", () => {
  render(<Planner />);
  const cancels = [
    () => fireEvent.keyDown(event(), { key: "Escape" }),
    () => fireEvent.pointerCancel(event(), pointer),
    () => drop(),
  ];
  for (const cancel of cancels) {
    start();
    expect(grid().dataset.switching).toBe("true");
    under = () => [target("2L")[0]];
    cancel();
    expect(grid().dataset.switching).toBe("false");
    expect(targets()).toHaveLength(0);
  }
  expect(replace).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a copy of the card follows the pointer and shows the section under it", async () => {
  render(<Planner />);
  start();
  expect(held()!.textContent).toContain("MATH 1L");
  under = () => [target("2L")[0]];
  fireEvent.pointerMove(event(), { ...pointer, clientX: 70, clientY: 70 });
  await waitFor(() => expect(held()!.textContent).toBe(target("2L")[0].textContent));
  expect(held()!.style.translate).toBe("60px 60px");
  under = () => [];
  fireEvent.pointerMove(event(), { ...pointer, clientX: 80, clientY: 80 });
  await waitFor(() => expect(held()!.textContent).toContain("MATH 1L"));
  fireEvent.keyDown(event(), { key: "Escape" });
  expect(held()).toBeNull();
  fireEvent.pointerUp(event(), pointer);
  start(change()[0]);
  expect(held()!.textContent).toContain("MATH 1L");
  drop(target("2L")[0]);
  expect(held()).toBeNull();
});

test("targets read like classes and sum up sections at the same time", () => {
  const physics = course(
    "PHYS",
    section("1L", at("M", 600)),
    section("2L", { ...at("T", 600), faculty: "Grace", enrolled: 7 }),
    section("3L", { ...at("F", 840), faculty: "Alan" }),
    section("4L", { ...at("F", 840), faculty: "Edsger", room: "Lab" }),
  );
  physics.code = "PHYS/APHY";
  const plan = { term: "T", courses: [{ id: "PHYS", sections: ["1L"] }] };
  render(<Week items={slots(plan, [physics])} switcher={{ plan, catalog: [physics], replace }} />);
  start(event("PHYS 1L"));
  const lines = targets().map((el) => Array.from(el.children, (line) => line.textContent));
  expect(lines[0].slice(0, 2)).toEqual(["PHYS 2LEnrolled / seats 7/40", "Grace"]);
  expect(lines[0][2]).toMatch(/^10:00 to 11:00 \/ Hall/);
  expect(lines[1]).toEqual(["PHYS 3L, 4L2 sections", "Alan, Edsger", "14:00 to 15:00 / 2 rooms"]);
});

test("a time stays available while any of its sections fits", () => {
  const physics = course(
    "PHYS",
    section("1L", at("M", 600)),
    section("2L", at("F", 840), at("R", 720)),
    section("3L", at("F", 840)),
  );
  const plan = {
    term: "T",
    courses: [
      { id: "PHYS", sections: ["1L"] },
      { id: "ART", sections: ["1L"] },
    ],
  };
  const all = [physics, art];
  render(<Week items={slots(plan, all)} switcher={{ plan, catalog: all, replace }} />);
  start(event("PHYS 1L"));
  expect(targets().map((el) => [el.querySelector("b")!.textContent, el.dataset.conflict])).toEqual([
    ["!\u00a0PHYS 2L", "true"],
    ["PHYS 2L, 3L", "false"],
  ]);
});

test("conflicts are marked on targets and named in the picker", async () => {
  render(<Planner />);
  start();
  expect(
    target("2L").map((el) => [el.dataset.conflict, el.querySelector("b")!.textContent]),
  ).toEqual([
    ["true", "!\u00a0MATH 2L"],
    ["true", "!\u00a0MATH 2L"],
  ]);
  expect(target("3L")[0].dataset.conflict).toBe("false");
  fireEvent.keyDown(event(), { key: "Escape" });
  fireEvent.pointerUp(event(), pointer);
  await userEvent.click(change()[0]);
  expect(screen.getByRole("button", { name: /^2L/ }).textContent).toContain(
    "Conflicts with ART 1L",
  );
  expect(screen.getByRole("button", { name: /^3L/ }).textContent).not.toContain("Conflicts");
});

test("the grid grows to show every target and shrinks afterwards", () => {
  for (const crop of [true, false]) {
    const view = render(<Planner crop={crop} />);
    const before = hours();
    expect(before).not.toContain("21:00");
    start();
    expect(hours()).toContain("21:00");
    if (!crop) {
      expect(target("6L")).toHaveLength(1);
    }
    fireEvent.keyDown(event(), { key: "Escape" });
    expect(hours()).toBe(before);
    view.unmount();
  }
});

test("the keyboard can cancel or change a section without losing focus", async () => {
  const user = userEvent.setup();
  render(<Planner />);
  event().focus();
  await user.tab();
  expect(document.activeElement).toBe(change()[0]);
  await user.keyboard("{Enter}");
  expect(options()).toEqual(["2L", "3L", "4L", "5L", "6L"]);
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(document.activeElement).toBe(change()[0]);
  expect(replace).not.toHaveBeenCalled();

  await user.keyboard("{Enter}");
  act(() => screen.getByRole("button", { name: /^2L/ }).focus());
  await user.keyboard("{Enter}");
  expect(replace).toHaveBeenCalledExactlyOnceWith("MATH", "2L");
  await waitFor(() => expect(document.activeElement).toBe(change("MATH 2L")[0]));
});

test("touch scrolls instead of dragging and can tap to change section", async () => {
  render(<Planner />);
  start(event(), { pointerType: "touch" });
  expect(targets()).toHaveLength(0);
  fireEvent.pointerUp(event(), { ...pointer, pointerType: "touch" });
  await userEvent.pointer({ keys: "[TouchA]", target: change()[0] });
  expect(screen.getByRole("dialog", { name: "Change section" })).toBeTruthy();
});
