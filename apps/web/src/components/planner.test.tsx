import { expect, test, vi } from "vite-plus/test";
import { render, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createAgent } from "@ui-sdk/react/agent";
import { Planner } from "./planner";
import { restore } from "@/lib/storage";
import { meeting } from "@/lib/meeting.fixture";
import type { Plan } from "@sabaq/shared";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));

const course = {
  id: "ANT110",
  code: "ANT 110",
  title: "Anthropology",
  credits: 6,
  us: 3,
  sections: [
    { component: "L", id: "1L", meetings: [{ ...meeting, day: "T" }, meeting] },
    { component: "L", id: "2L", meetings: [meeting] },
    { component: "Lb", id: "1Lb", meetings: [{ ...meeting, day: "M" }] },
  ],
};
test("preview, selection, conflicts, reload and isolated shared preview", async () => {
  const client = new QueryClient();
  const term = "spring-2027";
  client.setQueryData(["catalog", term], {
    rules: { ANT110: [] },
    courses: [course, { ...course, id: "TEST", code: "TEST" }],
    info: {
      term,
      stamp: "2026-12-14T21:23:11+05:00",
      changed: "2026-12-14T16:23:40Z",
      checked: "2026-12-14T19:49:16Z",
      delayed: true,
    },
  });

  const mount = (shared?: Plan) =>
    render(
      <QueryClientProvider client={client}>
        <Planner shared={shared} />
      </QueryClientProvider>,
    );
  const view = mount();
  expect(view.container.querySelector(".week")?.firstElementChild?.className).toBe("gridweek");
  expect(view.getByText("Schedule verification delayed")).toBeTruthy();
  expect(view.getByRole("link", { name: "Check NU Registrar" }).getAttribute("href")).toBe(
    "https://registrar.nu.edu.kz/course-schedules",
  );
  expect(view.container.querySelector("header")?.textContent).not.toMatch(/Spring 2027|ECTS/);
  expect(view.getByText(/14 Dec 2026.*21:23/).parentElement?.textContent).toMatch(
    /^Last change synced/,
  );
  expect(view.getByText(/15 Dec 2026.*00:49/)).toBeTruthy();
  expect(view.queryByRole("combobox", { name: "Term" })).toBeNull();
  expect(view.getByRole("combobox", { name: "Plan" }).textContent).toContain("My schedule");
  const header = within(view.container.querySelector("header")!);
  const sidebar = within(view.container.querySelector<HTMLElement>('[data-slot="sidebar"]')!);
  expect(header.getByRole("link", { name: "GitHub" })).toBeTruthy();
  fireEvent.click(sidebar.getByRole("button", { name: "Toggle Sidebar" }));
  expect(view.container.querySelector('[data-slot="sidebar"]')?.getAttribute("data-state")).toBe(
    "collapsed",
  );
  expect(header.getByRole("link", { name: "GitHub" })).toBeTruthy();
  fireEvent.click(header.getByRole("button", { name: "Toggle Sidebar" }));
  expect(header.getByRole("link", { name: "GitHub" })).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Plan actions" }));
  fireEvent.click(await view.findByText("Rename"));
  fireEvent.change(await view.findByLabelText("Plan name"), { target: { value: "Autumn" } });
  fireEvent.click(view.getByText("Save"));
  await waitFor(() => expect(view.queryByLabelText("Plan name")).toBeNull());
  async function add(code: string) {
    fireEvent.input(view.getByRole("combobox", { name: "Search courses" }), {
      target: { value: code },
    });
    await view.findByText(code);
    fireEvent.keyDown(view.getByRole("combobox", { name: "Search courses" }), { key: "Enter" });
    await view.findByRole("group", { name: code + " sections" });
  }
  fireEvent.input(view.getByRole("combobox", { name: "Search courses" }), {
    target: { value: "Ada" },
  });
  expect(await view.findAllByText("1L / Ada")).toHaveLength(2);
  fireEvent.keyDown(view.getByRole("combobox", { name: "Search courses" }), { key: "Escape" });
  await waitFor(() => expect(view.queryByText("1L / Ada")).toBeNull());
  fireEvent.input(view.getByRole("combobox", { name: "Search courses" }), {
    target: { value: "Ada" },
  });
  fireEvent.click(view.getAllByText("1L / Ada")[0]);
  await waitFor(() => expect(document.activeElement?.id).toBe("ANT110/1L"));
  const button = view.getByText("1L", { selector: "strong" });
  expect(view.getByRole("group", { name: "ANT 110 sections" }).contains(button)).toBe(true);
  const raw = localStorage.getItem("sabaq");
  fireEvent.focus(button);
  expect(view.container.querySelector(".offscreen")).toBeNull();
  expect(view.container.querySelectorAll(".week .preview")).toHaveLength(2);
  expect(view.container.querySelector(".week .preview")?.textContent).toContain("Ada");
  expect(localStorage.getItem("sabaq")).toBe(raw);
  fireEvent.click(button);
  expect(view.container.querySelectorAll(".week .event")).toHaveLength(2);
  expect(view.queryByText("Free")).toBeNull();
  expect(view.container.querySelectorAll(".weekday")).toHaveLength(6);
  const crop = view.getByRole("button", { name: "Crop" });
  expect(crop.parentElement?.contains(view.getByText("Course details"))).toBe(true);
  expect(crop.getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(crop);
  expect(view.container.querySelector(".hours")?.textContent).toBe("Time09:00");
  const lab = view.getByRole("button", { name: "1Lb" });
  const second = view.getByRole("button", { name: "2L" });
  fireEvent.click(lab);
  fireEvent.click(second);
  expect(button.closest("button")?.getAttribute("aria-pressed")).toBe("false");
  expect(lab.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(lab);
  fireEvent.click(button);
  expect(second.getAttribute("aria-pressed")).toBe("false");
  expect(view.container.querySelector("aside .meeting-details")).toBeNull();
  expect(view.container.querySelectorAll(".week .event")).toHaveLength(2);
  const row = view.container.querySelector<HTMLElement>(".course-row")!;
  const event = view.container.querySelector<HTMLElement>(".week .event")!;
  expect(row.style.getPropertyValue("--course-color")).toBe(
    event.style.getPropertyValue("--event-fill"),
  );
  fireEvent.click(view.getByRole("button", { name: "Remove ANT 110" }));
  fireEvent.click(view.getByText("Undo"));
  expect(view.container.querySelectorAll(".week .event")).toHaveLength(2);
  const redo = view.getByRole("button", { name: "Redo" });
  fireEvent.click(redo);
  expect(view.container.querySelectorAll(".week .event")).toHaveLength(0);
  expect(redo.hasAttribute("disabled")).toBe(true);
  fireEvent.click(view.getByText("Undo"));
  expect(redo.hasAttribute("disabled")).toBe(false);
  await add("TEST");
  expect(redo.hasAttribute("disabled")).toBe(true);
  expect(view.getByRole("button", { name: "1L" }).getAttribute("aria-description")).toContain(
    "Conflicts with ANT 110",
  );
  const conflicting = view.getByRole("button", { name: "1L", pressed: false });
  expect(conflicting.hasAttribute("data-conflict")).toBe(true);
  fireEvent.click(conflicting);
  expect(conflicting.querySelector("svg")).toBeNull();
  expect(view.container.querySelectorAll(".week .clash")).toHaveLength(4);
  expect(view.container.querySelector(".week .clash")?.getAttribute("aria-description")).toContain(
    "Conflict with TEST 1L, Tuesday 09:00 to 10:00",
  );
  const selected = view.getByRole("button", { name: "1L", pressed: true });
  expect(selected.querySelector("strong")?.textContent).toBe("1L");
  fireEvent.click(selected);
  expect(view.container.querySelectorAll(".week .clash")).toHaveLength(0);
  view.unmount();
  const saved = localStorage.getItem("sabaq");
  const reload = mount();
  expect(reload.getByText("Autumn")).toBeTruthy();
  fireEvent.click(reload.getByText("ANT 110"));
  fireEvent.click(reload.getByText("Course details"));
  const sections = await reload.findByLabelText("All sections");
  expect(reload.queryByText(/Enrollment as of|2027-01-11 to 2027-04-22/)).toBeNull();
  expect(within(sections).getByText("Lectures")).toBeTruthy();
  expect(within(sections).getByText("Labs")).toBeTruthy();
  const rows = within(sections).getAllByRole("rowheader", { hidden: true });
  expect(rows).toHaveLength(3);
  expect(sections.textContent).toContain("Tue, Thu");
  expect(reload.queryByText(/Selected sections|Other sections/)).toBeNull();
  expect(rows.map((row) => row.textContent)).toEqual(["1L", "2L", "1Lb"]);
  const sectionsTab = reload.getByText("Sections", { selector: '[role="tab"]' });
  const rulesTab = reload.getByText("Registration rules", { selector: '[role="tab"]' });
  expect(sectionsTab.getAttribute("aria-selected")).toBe("true");
  fireEvent.click(rulesTab);
  expect(await reload.findByText(/Registration rules unavailable/)).toBeTruthy();
  fireEvent.click(sectionsTab);
  expect(sectionsTab.getAttribute("aria-selected")).toBe("true");
  reload.unmount();
  const preview = mount({ term, courses: [{ id: "ANT110", sections: ["1L"] }] });
  expect(preview.getByRole("button", { name: "Crop" }).getAttribute("aria-pressed")).toBe("true");
  await waitFor(() => expect(preview.container.querySelectorAll(".week .event")).toHaveLength(2));
  expect(preview.queryByRole("button", { name: "Generate schedules" })).toBeNull();
  expect(preview.queryByRole("button", { name: /Change section/ })).toBeNull();
  expect(localStorage.getItem("sabaq")).toBe(saved);
});

test("search reveals later courses by scrolling and by keyboard after changing queries", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const term = "spring-2027";
  client.setQueryData(["catalog", term], {
    courses: Array.from({ length: 15 }, (_, index) => ({
      ...course,
      id: "TEST" + index,
      code: "TEST " + index,
    })),
  });
  const view = render(
    <QueryClientProvider client={client}>
      <Planner />
    </QueryClientProvider>,
  );
  const input = view.getByRole("combobox", { name: "Search courses" });
  const search = (value: string) => fireEvent.input(input, { target: { value } });
  search("TEST");
  const list = await view.findByRole("listbox", { hidden: true });
  expect(view.queryByText("TEST 14")).toBeNull();
  expect(view.queryByText("Search the course catalog")).toBeNull();
  fireEvent.scroll(list);
  expect(await view.findByText("TEST 14")).toBeTruthy();
  expect(list.lastElementChild?.textContent).toBe("Search the course catalog");
  search("TEST 0");
  search("TEST");
  await waitFor(() => expect(view.queryByText("TEST 14")).toBeNull());
  for (let i = 0; i < 13; i++) {
    fireEvent.keyDown(input, { key: "ArrowDown" });
  }
  expect(await view.findByText("TEST 14")).toBeTruthy();
  const choices = await createAgent().query({ within: "Search courses" });
  expect(JSON.stringify(choices)).toContain("Search the course catalog");
  fireEvent.click(view.getByText("Search the course catalog"));
  expect(navigate).toHaveBeenCalledWith({ to: "/catalog", search: { q: "TEST" } });
});

test("older plans retain selected sections when restored", () => {
  const plan = {
    name: "Spring",
    term: "spring-2027",
    courses: [{ id: "ANT110", sections: ["1L"] }],
  };
  localStorage.setItem(
    "sabaq",
    JSON.stringify({ active: 0, plans: [{ ...plan, backups: { ANT110: ["2L"] } }] }),
  );
  expect(restore()).toEqual({ active: 0, plans: [plan] });
});

test("current catalog shows timestamps without a registrar link", () => {
  const client = new QueryClient();
  const term = "spring-2027";

  client.setQueryData(["catalog", term], {
    courses: [course],
    info: {
      term,
      stamp: "2026-12-14T21:23:11+05:00",
      changed: "2026-12-14T16:23:40Z",
      checked: "2026-12-14T19:49:16Z",
      delayed: false,
    },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <Planner />
    </QueryClientProvider>,
  );
  expect(view.getByText(/14 Dec 2026.*21:23/)).toBeTruthy();
  expect(view.getByText(/15 Dec 2026.*00:49/)).toBeTruthy();
  expect(view.getByRole("link", { name: "GitHub" }).getAttribute("href")).toBe(
    "https://github.com/ieraasyl/sabaq",
  );
  expect(view.queryByText(/NU Registrar|Almaty time|Schedule verification delayed/)).toBeNull();
});

test("discard generation if a catalog refresh changes section details", async () => {
  const term = "spring-2027";
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const key = ["catalog", term];
  client.setQueryData(key, { courses: [course] });
  const saved = JSON.stringify({
    plans: [{ name: "Original", term, courses: [{ id: course.id, sections: ["1L"] }] }],
    active: 0,
  });
  localStorage.setItem("sabaq", saved);
  const view = render(
    <QueryClientProvider client={client}>
      <Planner />
    </QueryClientProvider>,
  );
  fireEvent.click(view.getByRole("button", { name: "Generate schedules" }));
  await view.findByText("Back to plan");
  // New enrollment numbers leave the generator open.
  const seats = course.sections.map((s) => ({
    ...s,
    meetings: s.meetings.map((m) => ({ ...m, enrolled: 31 })),
  }));
  client.setQueryData(key, { courses: [{ ...course, sections: seats }] });
  await view.findAllByText("31/40");
  expect(view.getByText("Back to plan")).toBeTruthy();
  client.setQueryData(key, { courses: [{ ...course, sections: course.sections.slice(1) }] });
  await view.findByText(/catalog changed/i);
  expect(view.queryByText("Back to plan")).toBeNull();
  expect(localStorage.getItem("sabaq")).toBe(saved);
  fireEvent.click(view.getByRole("button", { name: "Generate schedules" }));
  expect(await view.findByText(/Remove unavailable/)).toBeTruthy();
});

test("a new catalog version refreshes open tabs and reports changed classes", async () => {
  const term = "spring-2027";
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const terms = (version: string) => [
    {
      term,
      version,
      stamp: "2026-12-14T21:23:11+05:00",
      checked: null,
      changed: null,
      delayed: false,
    },
  ];
  client.setQueryData(["catalog", term], { courses: [course], info: terms("a")[0] });
  localStorage.setItem(
    "sabaq",
    JSON.stringify({
      plans: [{ name: "Original", term, courses: [{ id: course.id, sections: ["2L"] }] }],
      active: 0,
    }),
  );
  const moved = {
    ...course,
    rules: [],
    sections: course.sections.map((s) =>
      s.id === "2L" ? { ...s, meetings: [{ ...meeting, day: "F" }] } : s,
    ),
  };
  const fetched = vi.fn<typeof fetch>(async (url) =>
    Response.json(String(url).includes("terms") ? terms("b") : [moved]),
  );
  vi.stubGlobal("fetch", fetched);
  const view = render(
    <QueryClientProvider client={client}>
      <Planner />
    </QueryClientProvider>,
  );
  expect(view.queryByRole("region", { name: "Plan changes" })).toBeNull();
  expect(fetched).not.toHaveBeenCalled();
  await client.invalidateQueries({ queryKey: ["catalog", term] });
  const notice = within(await view.findByRole("region", { name: "Plan changes" }));
  expect(notice.getByText("Time: was Thu 09:00 to 10:00, now Fri 09:00 to 10:00.")).toBeTruthy();
  const event = view.container.querySelector(".week .event")!;
  expect(event.getAttribute("aria-description")).toBe("Changed since you last checked");
  fireEvent.click(notice.getByRole("button", { name: "ANT 110 2L" }));
  await waitFor(() => expect(document.activeElement?.id).toBe("ANT110/2L"));
  fireEvent.click(notice.getByRole("button", { name: "Dismiss changes" }));
  expect(view.queryByRole("region", { name: "Plan changes" })).toBeNull();
  expect(event.hasAttribute("data-changed")).toBe(false);
});

test("adding a course beyond the plan limit keeps the saved plan intact", async () => {
  const term = "spring-2027";
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const catalog = Array.from({ length: 51 }, (_, i) => ({
    ...course,
    id: "TEST" + (100 + i),
    code: "TEST " + (100 + i),
  }));
  client.setQueryData(["catalog", term], { courses: catalog });
  const library = {
    active: 0,
    plans: [
      {
        term,
        name: "Full",
        courses: catalog
          .slice(0, 50)
          .map((c, i) => ({ id: c.id, sections: i === 0 ? ["1L"] : [] })),
      },
    ],
  };
  localStorage.setItem("sabaq", JSON.stringify(library));
  const view = render(
    <QueryClientProvider client={client}>
      <Planner />
    </QueryClientProvider>,
  );
  const input = view.getByRole("combobox", { name: "Search courses" });
  fireEvent.input(input, { target: { value: "TEST150" } });
  fireEvent.click(await view.findByRole("option", { name: /TEST 150/ }));
  expect(await view.findByText(/A plan can hold up to 50 courses/)).toBeTruthy();
  expect(restore()).toEqual(library);
});
