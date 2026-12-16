import { beforeEach, expect, test, vi } from "vite-plus/test";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createAgent } from "@ui-sdk/react/agent";
import { solve } from "@sabaq/shared/scheduling";
import type { GenerationRequest, GenerationResult } from "@sabaq/shared/scheduling";
import type { Course, Plan } from "@sabaq/shared";
import { meeting } from "@/lib/meeting.fixture";
import { Generator } from "./generator";

const at = (day: string, hour: number) => ({ ...meeting, day, a: hour * 60, b: hour * 60 + 60 });
const catalog: Array<Course> = [
  {
    id: "ANT110",
    code: "ANT 110",
    title: "Anthropology",
    credits: 6,
    us: 3,
    sections: [
      { component: "L", id: "1L", meetings: [at("M", 9)] },
      { component: "L", id: "2L", meetings: [at("T", 12)] },
      { component: "Lb", id: "1Lb", meetings: [at("M", 14)] },
    ],
  },
  {
    id: "BIO101",
    code: "BIO 101",
    title: "Biology",
    credits: 6,
    us: 3,
    sections: [
      { component: "L", id: "1L", meetings: [at("M", 9)] },
      { component: "L", id: "2L", meetings: [at("W", 10)] },
    ],
  },
];
const plan: Plan = {
  term: "spring-2027",
  courses: [
    { id: "ANT110", sections: ["1L"] },
    { id: "BIO101", sections: ["1L"] },
  ],
};

let requests: Array<GenerationRequest>;
let workers: Array<FakeWorker>;
let respond: (request: GenerationRequest) => GenerationResult | null;
class FakeWorker {
  onmessage?: (event: { data: GenerationResult }) => void;
  onerror?: () => void;
  terminate = vi.fn();
  constructor() {
    workers.push(this);
  }
  postMessage(request: GenerationRequest) {
    requests.push(structuredClone(request));
    queueMicrotask(() =>
      act(() => {
        const data = respond(request);
        if (data) {
          this.onmessage?.({ data });
        } else {
          this.onerror?.();
        }
      }),
    );
  }
}
beforeEach(() => {
  requests = [];
  workers = [];
  respond = solve;
  vi.stubGlobal("Worker", FakeWorker);
});

function mount(props: Partial<React.ComponentProps<typeof Generator>> = {}) {
  const calls = { onPreview: vi.fn(), onSave: vi.fn(), onClose: vi.fn() };
  return {
    ...calls,
    ...render(<Generator plan={plan} catalog={catalog} {...calls} {...props} />),
  };
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const row = (name: string) =>
  within(screen.getByRole("button", { name }).closest<HTMLElement>("li")!);
const last = () => requests.at(-1)!;
async function view() {
  await screen.findByText(/found$/);
  press("Generate schedules");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}
const pressed = (name: string) =>
  screen.getByRole("button", { name }).getAttribute("aria-pressed") === "true";
async function pick(label: string, option: string) {
  fireEvent.click(screen.getByRole("combobox", { name: label }));
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

test("browse, rank, save and leave generated schedules", async () => {
  const { onPreview, onSave, onClose } = mount();
  await view();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Settings" }));
  const { results } = solve(last());
  expect(results).toHaveLength(3);
  expect(screen.getByText("1 of 3")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Previous schedule" })).toHaveProperty(
    "disabled",
    true,
  );
  press("Next schedule");
  expect(onPreview).toHaveBeenLastCalledWith(results[1].plan);
  press("Save as plan");
  expect(onSave).toHaveBeenCalledExactlyOnceWith(results[1].plan);
  expect(onClose).not.toHaveBeenCalled();

  await pick("Rank by", "Fewest changes");
  await waitFor(() => expect(last().ranking).toBe("minimal-change"));
  await screen.findByText("1 of 3");
  expect(onPreview).toHaveBeenLastCalledWith(solve(last()).results[0].plan);

  press("Back to plan");
  expect(onPreview).toHaveBeenLastCalledWith(null);
  expect(onClose).toHaveBeenCalledOnce();
});

test("locks, exclusions and skipped components stay consistent", async () => {
  mount();
  await screen.findByText(/found$/);
  press("ANT 110");
  expect(row("Lock ANT 110 2L").getByText("2 schedules")).toBeTruthy();
  expect(row("Lock ANT 110 1L").getByText("1 schedule")).toBeTruthy();

  press("Lock ANT 110 1L");
  press("Lock ANT 110 2L");
  expect(last().locked).toEqual([{ courseId: "ANT110", sectionId: "2L" }]);
  expect(row("Lock ANT 110 1L").getByText("2L is locked")).toBeTruthy();
  press("Exclude ANT 110 2L");
  expect(last()).toMatchObject({
    locked: [],
    excluded: [{ courseId: "ANT110", sectionId: "2L" }],
  });
  press("Include ANT 110 Lecture");
  expect(last()).toMatchObject({
    locked: [],
    excluded: [],
    skipped: [{ courseId: "ANT110", component: "L" }],
  });
  expect(screen.queryByRole("button", { name: "Lock ANT 110 1L" })).toBeNull();
  press("Include ANT 110 Lecture");
  expect(last().skipped).toEqual([]);
  expect(workers.slice(0, -1).every((w) => w.terminate.mock.calls.length)).toBe(true);
});

test("time preferences block days and hours and explain impossible filters", async () => {
  const { onPreview } = mount();
  await screen.findByText(/found$/);
  press("Wednesday");
  expect(last().blocked).toEqual([{ day: "W", start: 0, end: 1440 }]);
  await pick("No classes before", "10:00");
  await waitFor(() => expect(last().blocked).toContainEqual({ day: "M", start: 0, end: 600 }));
  await pick("No classes after", "13:00");
  await waitFor(() => expect(last().blocked).toContainEqual({ day: "M", start: 780, end: 1440 }));
  expect(await screen.findByText(/sections match your filters/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Generate schedules" })).toHaveProperty(
    "disabled",
    true,
  );
  expect(onPreview).toHaveBeenLastCalledWith(null);
});

test("repairs lock the section and keep unchosen components out", async () => {
  const lock = { courseId: "ANT110", sectionId: "1L" };
  const { onPreview } = mount({ initialLock: lock });
  await screen.findByText(/found$/);
  expect(last()).toMatchObject({
    ranking: "minimal-change",
    locked: [lock],
    skipped: [{ courseId: "ANT110", component: "Lb" }],
  });
  expect(pressed("Lock ANT 110 1L")).toBe(true);
  expect(onPreview).toHaveBeenLastCalledWith({
    ...plan,
    courses: [plan.courses[0], { id: "BIO101", sections: ["2L"] }],
  });
});

test("partial results and caveats are labelled, then searched for longer", async () => {
  const metrics = { ...solve({ plan, catalog }).results[0].metrics, untimed: 2 };
  respond = ({ budget }) => ({
    count: 40,
    counts: { "ANT110/1L": 40 },
    exhaustive: !!budget,
    results: [{ plan, metrics }],
  });
  mount();
  await screen.findByText("At least 40 schedules found");
  press("ANT 110");
  expect(screen.getByText("At least 40 schedules")).toBeTruthy();
  expect(screen.getAllByText("None found yet")).toHaveLength(2);
  await view();
  expect(screen.getByText(/2 sections without a full timetable/)).toBeTruthy();
  expect(screen.getByText(/showing the top 1/)).toBeTruthy();
  expect(
    screen.getAllByText(/Seats, prerequisites and registration priority/).length,
  ).toBeGreaterThan(0);
  press("Search longer");
  expect(await screen.findByText(/^40 schedules found/)).toBeTruthy();
  expect(last().budget).toBe(1_000_000);
  expect(screen.queryByRole("button", { name: "Search longer" })).toBeNull();
});

test("recovers from a worker failure", async () => {
  respond = () => null;
  const { onPreview } = mount();
  expect(await screen.findByText(/Could not generate schedules/)).toBeTruthy();
  expect(onPreview).toHaveBeenLastCalledWith(null);
  respond = solve;
  press("Try again");
  expect(await screen.findByText("3 schedules found")).toBeTruthy();
});

test("dismissing the first settings sheet returns to the plan", async () => {
  const { onClose, onPreview } = mount();
  await screen.findByText(/found$/);
  press("Close");
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(onPreview).toHaveBeenLastCalledWith(null);
});

test("dismissing reopened settings keeps the results", async () => {
  const { onClose } = mount();
  await view();
  press("Settings");
  await screen.findByRole("dialog");
  press("Close");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByText("1 of 3")).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
});

test("agents can find the settings by name", async () => {
  mount();
  await screen.findByText(/found$/);
  const snapshot = JSON.stringify(createAgent().snapshot());
  for (const name of ["Rank by", "No classes before", "No classes after", "Days off", "Courses"]) {
    expect(snapshot).toContain(name);
  }
});
