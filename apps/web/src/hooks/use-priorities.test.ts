import { act, renderHook } from "@testing-library/react";
import { expect, test } from "vite-plus/test";
import { usePriorities } from "./use-priorities";

const profile = { school: "SCAI", program: "Computer Science", year: 3, pending: false };
const term = "test-priorities";
const plans = ["A", "B"].map((id) => ({ term, courses: [{ id, sections: [] }] }));
const catalog = (first: string) =>
  ["A", "B"].map((id) => ({
    id,
    code: id,
    title: id,
    credits: 6,
    us: 3,
    sections: [],
    priorities: [first, "Computer Science", "", ""],
  }));

test("notices follow the active plan and survive shared previews, missing data and reloads", () => {
  const key = "sabaq.priorities." + term;
  localStorage.removeItem(key);
  const initialProps = { active: 0, all: catalog("Computer Science"), enabled: true };
  const mount = () =>
    renderHook(({ active, all, enabled }) => usePriorities(plans[active], plans, all, enabled), {
      initialProps,
    });
  const view = mount();
  act(() => view.result.current.save(profile));
  expect(view.result.current.changes).toEqual([]);
  const saved = localStorage.getItem(key);
  const changed = { ...initialProps, all: catalog("SSH") };
  view.rerender({ ...changed, enabled: false });
  expect(view.result.current.changes).toEqual([]);
  expect(localStorage.getItem(key)).toBe(saved);
  view.rerender({ ...changed, all: [] });
  view.rerender(changed);
  expect(view.result.current.changes).toMatchObject([{ code: "A", before: "P1", after: "P2" }]);
  act(() => view.result.current.dismiss());
  view.unmount();
  const next = mount();
  next.rerender(changed);
  expect(next.result.current.changes).toEqual([]);
  next.rerender({ ...changed, active: 1 });
  expect(next.result.current.changes).toMatchObject([{ code: "B", before: "P1", after: "P2" }]);
  act(() => next.result.current.save({ ...profile, program: "Mathematics" }));
  expect(next.result.current.changes).toEqual([]);
  act(() => next.result.current.save(null));
  expect(localStorage.getItem(key)).toBeNull();
  next.unmount();
});
