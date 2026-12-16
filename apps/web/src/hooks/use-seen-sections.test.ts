import { beforeEach, expect, test } from "vite-plus/test";
import { act, renderHook } from "@testing-library/react";
import type { Course, Meeting, Plan } from "@sabaq/shared";
import { meeting } from "@/lib/meeting.fixture";
import { restoreSeen } from "@/lib/storage";
import { useSeenSections } from "./use-seen-sections";

const term = "spring-2027";
const course = (id: string, changes: Partial<Meeting> = {}): Course => ({
  id,
  code: id,
  title: id,
  credits: 6,
  us: 3,
  sections: [{ id: "1L", component: "L", meetings: [{ ...meeting, ...changes }] }],
});
const planOf = (...ids: Array<string>): Plan => ({
  term,
  courses: ids.map((id) => ({ id, sections: ["1L"] })),
});
const later = { a: 660, b: 720 };
const open = (catalog: Array<Course>, plans = [planOf("A", "B")], enabled = true) =>
  renderHook((props) => useSeenSections(props), {
    initialProps: { plan: plans[0], plans, catalog, enabled },
  });
/** Opens the app as a new visit and returns what it reports. */
const visit = (catalog: Array<Course>, plans?: Array<Plan>) =>
  open(catalog, plans).result.current.changes.map(({ label, status, overlaps, diff }) => ({
    label,
    status,
    overlaps,
    kinds: diff.map((d) => d.kind),
  }));
const keys = () => Object.keys(restoreSeen()[term]);
const original = [course("A"), course("B", later)];
const changed = { status: "changed", overlaps: [], kinds: ["time"] };

beforeEach(() => {
  expect(visit(original)).toEqual([]);
  expect(keys()).toEqual(["A/1L", "B/1L"]);
});

test("reports a move until it is dismissed", () => {
  const moved = [course("A", { day: "M" }), original[1]];
  expect(visit(moved)).toEqual([{ ...changed, label: "A 1L" }]);
  const view = open(moved);
  act(() => view.result.current.dismiss());
  expect(view.result.current.changes).toEqual([]);
  expect(visit(moved)).toEqual([]);
});

test("ignores noise, an empty catalog and invalid storage", () => {
  expect(visit([course("A", { enrolled: 9, room: "Hall, A - cap:90" }), original[1]])).toEqual([]);
  expect(visit([])).toEqual([]);
  expect(keys()).toEqual(["A/1L", "B/1L"]);
  localStorage.setItem("sabaq.seen", '{"spring-2027":{"A/1L":{}}}');
  expect(visit([course("A", { day: "M" }), original[1]])).toEqual([]);
});

test("reports a removal once, then its return", () => {
  const without = [original[1]];
  const view = open(without);
  expect(view.result.current.changes).toMatchObject([{ label: "A 1L", status: "removed" }]);
  act(() => view.result.current.dismiss());
  expect(visit(without)).toEqual([]);
  expect(visit([course("A", { day: "M" }), original[1]])).toEqual([
    { ...changed, label: "A 1L", status: "returned" },
  ]);
});

test("separates new conflicts from existing ones and lists them first", () => {
  const plans = [planOf("A", "B", "C")];
  const before = [course("A"), course("B", later), course("C", later)];
  visit(before, plans);
  // A moves onto B and C, while B and C shift together and still overlap.
  const shifted = { a: 665, b: 725 };
  const after = [course("A", shifted), course("B", shifted), course("C", shifted)];
  expect(visit(after, plans).map(({ label, overlaps }) => [label, overlaps])).toEqual([
    ["A 1L", ["B 1L", "C 1L"]],
    ["B 1L", ["A 1L"]],
    ["C 1L", ["A 1L"]],
  ]);
  expect(visit([before[0], course("B", shifted), before[2]], plans)).toEqual([
    { ...changed, label: "B 1L" },
  ]);
});

test("tracks every saved plan and forgets unused sections", () => {
  const view = open(original, [planOf("A"), planOf("B")]);
  expect(keys()).toEqual(["A/1L", "B/1L"]);
  view.rerender({ plan: planOf("A"), plans: [planOf("A")], catalog: original, enabled: true });
  expect(keys()).toEqual(["A/1L"]);
});

test("does nothing for shared plans", () => {
  const stored = localStorage.getItem("sabaq.seen");
  const view = open([course("A", { day: "M" })], [planOf("A")], false);
  expect(view.result.current.changes).toEqual([]);
  expect(localStorage.getItem("sabaq.seen")).toBe(stored);
});
