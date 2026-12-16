import { expect, test, vi } from "vite-plus/test";
import { fireEvent, render } from "@testing-library/react";
import { PlanChanges } from "./plan-changes";
import { meeting } from "@/lib/meeting.fixture";

test("describes changes in words and opens only sections that still exist", () => {
  const open = vi.fn();
  const dismiss = vi.fn();
  const section = { id: "1L", component: "L", meetings: [meeting] };
  const view = render(
    <PlanChanges
      open={open}
      dismiss={dismiss}
      changes={[
        { courseId: "A", section, label: "A 1L", status: "removed", overlaps: [], diff: [] },
        {
          courseId: "B",
          section,
          label: "B 1L",
          status: "changed",
          overlaps: ["C 1L"],
          diff: [{ kind: "time", label: "Time", from: "Mon 09:00", to: "Tue 12:00" }],
        },
      ]}
    />,
  );
  expect(view.getByRole("status").textContent).toBe("2 classes in your plan changed");
  expect(view.getByText("Time: was Mon 09:00, now Tue 12:00.")).toBeTruthy();
  expect(view.getByText("Now overlaps C 1L.")).toBeTruthy();
  expect(view.queryByRole("button", { name: "A 1L" })).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "B 1L" }));
  expect(open).toHaveBeenCalledWith("B", "1L");
  fireEvent.click(view.getByRole("button", { name: "Dismiss changes" }));
  expect(dismiss).toHaveBeenCalledOnce();
});
