import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, within } from "@testing-library/react";
import { expect, test, vi } from "vite-plus/test";
import type { CatalogUpdate, CourseChange } from "@sabaq/shared/changes";
import { meeting } from "@/lib/meeting.fixture";
import { blank, persist } from "@/lib/storage";
import { CatalogChanges } from "./catalog-changes";

const term = "spring-2027";
const side = { code: "ANT 110", title: "Anthropology", us: 3, credits: 6, sections: [] };
const section = (id: string, day: string) => ({
  id,
  component: "L",
  meetings: [{ ...meeting, day }],
});
const update = (published: string, courses: Array<CourseChange>): CatalogUpdate => ({
  version: "b",
  previous: "a",
  stamp: published,
  published,
  courses,
});

function open(...replies: Array<{ updates: Array<CatalogUpdate>; next: string | null } | null>) {
  const fetch = vi.fn<(url: string) => Promise<Response>>();
  for (const reply of replies) {
    fetch.mockResolvedValueOnce(Response.json(reply, { status: reply ? 200 : 500 }));
  }
  vi.stubGlobal("fetch", fetch);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <CatalogChanges term={term} />
    </QueryClientProvider>,
  );
  return { fetch, view };
}

test("describes changes, filters to planned courses and loads older updates", async () => {
  persist({ plans: [{ ...blank(term), courses: [{ id: "ANT110", sections: [] }] }], active: 0 });
  const latest = "2026-12-15T13:39:39.000000+00:00";
  const { fetch, view } = open(
    {
      updates: [
        update(latest, [
          {
            id: "ANT110",
            before: {
              ...side,
              rules: ["", "", "", "Biology"],
              sections: [section("1L", "M"), section("2L", "M")],
            },
            after: {
              ...side,
              rules: ["", "", "", "Physics"],
              sections: [section("1L", "T"), section("3L", "F")],
            },
          },
          {
            id: "ELCE350",
            before: null,
            after: { ...side, code: "ELCE 350", sections: [section("1L", "M")] },
          },
        ]),
      ],
      next: latest,
    },
    {
      updates: [
        update("2026-12-15T10:45:41.000000+00:00", [
          { id: "ELCE355", before: { ...side, code: "ELCE 355" }, after: null },
        ]),
      ],
      next: null,
    },
  );
  expect(await view.findByRole("heading", { name: /15 December 2026.*18:39/ })).toBeTruthy();
  expect(view.getByText("2 courses")).toBeTruthy();
  const course = within(view.getByRole("heading", { name: "ANT 110" }).closest("li")!);
  expect(course.getByText("Time").nextElementSibling?.textContent).toMatch(
    /^Before: Mon .*\. Now: Tue /,
  );
  expect(course.getByText("Priority 1").nextElementSibling?.textContent).toBe(
    "Before: Biology. Now: Physics",
  );
  expect(course.getByText("2L").parentElement?.textContent).toContain("Removed");
  expect(course.getByText("3L").parentElement?.textContent).toContain("Added");
  expect(view.getByText("Sections: 1L")).toBeTruthy();

  fireEvent.click(view.getByRole("button", { name: "Show older" }));
  expect(await view.findByText("ELCE 355")).toBeTruthy();
  expect(new URL(fetch.mock.calls[1][0], "http://localhost").searchParams.get("before")).toBe(
    latest,
  );
  expect(view.queryByRole("button", { name: "Show older" })).toBeNull();

  fireEvent.click(view.getByRole("button", { name: "My courses" }));
  expect(view.getByText("1 course")).toBeTruthy();
  expect(view.queryByText("ELCE 350")).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "My courses" }));
  expect(view.queryByText("ELCE 350")).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "All courses" }));
  expect(view.getByText("ELCE 355")).toBeTruthy();
});

test("loads older updates to find changes to planned courses", async () => {
  persist({ plans: [{ ...blank(term), courses: [{ id: "ANT110", sections: [] }] }], active: 0 });
  const latest = "2026-12-15T13:39:39.000000+00:00";
  const { view } = open(
    {
      updates: [
        update(latest, [{ id: "ELCE350", before: null, after: { ...side, code: "ELCE 350" } }]),
      ],
      next: latest,
    },
    {
      updates: [
        update("2026-12-15T10:45:41.000000+00:00", [{ id: "ANT110", before: null, after: side }]),
      ],
      next: null,
    },
  );
  expect(await view.findByText("ELCE 350")).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "My courses" }));
  expect(await view.findByRole("heading", { name: "ANT 110" })).toBeTruthy();
  expect(view.queryByText("ELCE 350")).toBeNull();
  expect(view.queryByRole("button", { name: "Show older" })).toBeNull();
});

test("recovers from a failed request and explains an empty history", async () => {
  const { view } = open(null, { updates: [], next: null });
  fireEvent.click(await view.findByRole("button", { name: "Retry" }));
  expect(await view.findByText("No changes yet")).toBeTruthy();
  expect(view.queryByRole("alert")).toBeNull();
});
