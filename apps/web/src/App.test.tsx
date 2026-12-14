import { expect, test, vi } from "vite-plus/test";
import { render, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ICAL from "ical.js";
import { calendar } from "./export";
import App from "./App";
const meeting = {
  start: "2027-01-11",
  end: "2027-04-22",
  day: "R",
  a: 540,
  b: 600,
  room: "Hall, A",
  faculty: "Ada",
  capacity: 40,
  enrolled: 0,
  online: false,
};
const course = {
  id: "ANT110",
  code: "ANT 110",
  title: "Anthropology",
  credits: 6,
  us: 3,
  sections: [{ component: "L", id: "1L", meetings: [{ ...meeting, day: "T" }, meeting] }],
};
test("Thursday recurrence includes final day", () => {
  const data = calendar("spring-2027", [
    { ...meeting, label: "ANT 110 1L", section: "1L", course: "ANT110", preview: false, color: 0 },
  ]);
  const event = new ICAL.Event(
    new ICAL.Component(ICAL.parse(data)).getFirstSubcomponent("vevent")!,
  );
  const iter = event.iterator();
  expect(iter.next()?.toString()).toBe("2027-01-14T09:00:00");
  for (let i = 0; i < 13; i++) {
    iter.next();
  }
  expect(iter.next()?.toString()).toBe("2027-04-22T09:00:00");
  expect(iter.next()).toBeFalsy();
  expect(event.location).toBe("Hall, A");
});
test("preview, selection, conflicts, reload and isolated shared preview", async () => {
  const client = new QueryClient();
  const term = "spring-2027";
  client.setQueryData(["catalog", term], [course, { ...course, id: "TEST", code: "TEST" }]);
  client.setQueryData(["terms"], [{ term, stamp: "2026-12-14" }]);
  client.setQueryData(["rules", term, "ANT110"], []);
  client.setQueryData(["share", "sample"], { term, courses: [{ id: "ANT110", sections: ["1L"] }] });
  const mount = (shared?: string) =>
    render(
      <QueryClientProvider client={client}>
        <App shared={shared} />
      </QueryClientProvider>,
    );
  const view = mount();
  vi.spyOn(window, "prompt").mockReturnValue("Autumn");
  fireEvent.click(view.getByTitle("Rename"));
  function add(code: string) {
    fireEvent.change(view.getByRole("searchbox"), { target: { value: code } });
    fireEvent.click(view.getByText(code));
  }
  add("ANT 110");
  const button = view.getByText("1L", { selector: "strong" });
  const raw = localStorage.getItem("sabaq");
  fireEvent.focus(button);
  expect(view.container.querySelectorAll(".week .preview")).toHaveLength(2);
  expect(localStorage.getItem("sabaq")).toBe(raw);
  fireEvent.click(button);
  expect(view.container.querySelectorAll(".week .event")).toHaveLength(2);
  add("TEST");
  fireEvent.click(view.getByText("1L", { selector: "strong" }));
  expect(view.container.querySelectorAll(".week .clash")).toHaveLength(4);
  fireEvent.click(view.getByText(/1L ✓/));
  expect(view.container.querySelectorAll(".week .clash")).toHaveLength(0);
  view.unmount();
  const saved = localStorage.getItem("sabaq");
  const reload = mount();
  expect(reload.getByText("Autumn")).toBeTruthy();
  reload.unmount();
  const preview = mount("sample");
  await waitFor(() => expect(preview.container.querySelectorAll(".week .event")).toHaveLength(2));
  expect(localStorage.getItem("sabaq")).toBe(saved);
  preview.unmount();
  vi.restoreAllMocks();
});
