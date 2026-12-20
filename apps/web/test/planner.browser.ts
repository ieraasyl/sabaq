/// <reference types="node" />
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import type { Locator } from "playwright";
import { meeting } from "../src/lib/meeting.fixture.ts";

async function center(el: Locator) {
  await el.waitFor();
  // A dropped card glides back into place, so measure it once it has landed.
  await el.evaluate((node) =>
    Promise.allSettled(node.getAnimations().map((animation) => animation.finished)),
  );
  const box = await el.boundingBox();
  assert.ok(box);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// The opening animation scales the dialog without changing its layout.
function layoutBox(locator: Locator) {
  return locator.evaluate((el: HTMLElement) => [
    el.offsetLeft,
    el.offsetTop,
    el.offsetWidth,
    el.offsetHeight,
  ]);
}

const term = "spring-2027";
const course = {
  priorities: ["Computer Science", "SSH", "", ""],
  code: "ANT 110",
  id: "ANT110",
  title: "Anthropology",
  credits: 6,
  us: 3,
  sections: [
    { component: "L", id: "1L", meetings: [{ ...meeting, day: "M" }] },
    { component: "L", id: "2L", meetings: [{ ...meeting, day: "T" }, meeting] },
    { component: "L", id: "3L", meetings: [{ ...meeting, day: "F" }] },
    { component: "L", id: "4L", meetings: [{ ...meeting, day: "F", faculty: "Grace" }] },
    { component: "L", id: "5L", meetings: [{ ...meeting, day: "W" }] },
    { component: "Lb", id: "1Lb", meetings: [{ ...meeting, day: "W" }] },
  ],
};
const initial = {
  plans: [{ term, name: "Original", courses: [{ id: course.id, sections: ["1L", "1Lb"] }] }],
  active: 0,
};
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, hasTouch: true });
  const errors: Array<string> = [];
  let historyRequests = 0;
  const schedules: Array<string> = [];
  const economics = {
    ...course,
    id: "ECON120",
    code: "ECON 120",
    title: "Economics",
    priorities: ["SoE", "", "Business Administration (UG), SCAI, SoM", ""],
  };
  let includeEconomics = false;
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5000);
  // Serve the built app and its worker without a dev server or a database.
  await page.route("**/*", async (route) => {
    const { origin, pathname: path } = new URL(route.request().url());
    if (origin !== "http://localhost") {
      return route.abort();
    }
    if (path.startsWith("/api/")) {
      const catalog = includeEconomics ? [course, economics] : [course];
      const json = path.startsWith("/api/catalog/")
        ? catalog.map(({ priorities, ...c }) => ({
            ...c,
            rules: [{ page: 1, context: "", fields: ["", "", "", ...priorities] }],
          }))
        : [];
      return route.fulfill({ json });
    }
    if (path.includes("/prerequisite-history-")) {
      historyRequests++;
    }
    if (path.includes("/schedule-")) {
      schedules.push(path);
    }
    const asset = path === "/" || path === "/catalog" ? "index.html" : path.slice(1);
    return route.fulfill({ path: fileURLToPath(new URL("../dist/" + asset, import.meta.url)) });
  });
  await page.addInitScript((value) => {
    if (!sessionStorage.getItem("emptyPlan")) {
      localStorage.setItem("sabaq", JSON.stringify(value));
    }
  }, initial);
  await page.goto("http://localhost/");
  const stored = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("sabaq")!) as typeof initial);
  const button = (name: string | RegExp) =>
    page.getByRole("button", { name, exact: typeof name === "string" });
  async function drag(target: string) {
    const from = await center(button(/^ANT 110 1L Enrolled/));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y);
    const to = await center(page.locator("[data-sections]").filter({ hasText: target }).first());
    await page.mouse.move(to.x, to.y, { steps: 4 });
  }
  await drag("2L");
  await page.locator('[data-sections][data-active="true"]').nth(1).waitFor();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  assert.deepEqual(await stored(), initial);
  await page.setViewportSize({ width: 1280, height: 540 });
  await drag("2L");
  await page.mouse.move(750, 535);
  await page.waitForFunction(() => document.querySelector(".canvas")!.scrollTop > 30);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.locator(".canvas").evaluate((el) => (el.scrollTop = 0));
  await drag("3L");
  await page.mouse.up();
  await page.getByRole("dialog").getByText("4L").click();
  assert.deepEqual((await stored()).plans[0].courses[0].sections, ["1Lb", "4L"]);
  await button("Undo").click();
  await drag("2L");
  await page.mouse.up();
  await page.locator(".week .event").filter({ hasText: "ANT 110 2L" }).nth(1).waitFor();
  assert.deepEqual((await stored()).plans[0].courses[0].sections, ["1Lb", "2L"]);
  await button("Undo").click();
  await button("Change section for ANT 110 1L").press("Enter");
  await page.getByRole("dialog").getByText("5L").click();
  await button("Find alternatives").click();
  await page
    .getByText(/No combination fits/)
    .first()
    .waitFor();
  assert.equal(await button("Lock ANT 110 5L").getAttribute("aria-pressed"), "true");
  await page.keyboard.press("Escape");
  await button("Undo").waitFor();
  await page.locator('button[title="Generate schedules"]:focus').waitFor();
  await button("Undo").click();
  assert.deepEqual(await stored(), initial);
  await button("Generate schedules").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /generate/i })
    .click();
  await button("Next schedule").click();
  await button(/save as plan/i).waitFor();
  assert.deepEqual(await stored(), initial);
  await button(/save as plan/i).click();
  await page.getByLabel("Plan name").fill("Alternative");
  await button("Save").click();
  await page.getByText("Alternative", { exact: true }).first().waitFor();
  await page.locator('button[title="Generate schedules"]:focus').waitFor();
  const library = await stored();
  assert.equal(library.active, 1);
  assert.deepEqual(library.plans[0], initial.plans[0]);
  assert.equal(library.plans[1].name, "Alternative");
  assert.notDeepEqual(library.plans[1].courses, initial.plans[0].courses);
  await page.setViewportSize({ width: 390, height: 844 });
  await button(/Change section for ANT 110/)
    .first()
    .tap();
  await page.getByRole("dialog").getByText("Change section", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.deepEqual(await stored(), library);
  for (const width of [320, 390, 800, 900]) {
    await page.setViewportSize({ width, height: 844 });
    // Crossing the phone breakpoint takes a frame. A header that keeps wrapping times out.
    await page.waitForFunction(
      () => document.querySelector(".planner-header")!.getBoundingClientRect().height < 60,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await button("More").tap();
  await page.getByRole("menuitemradio", { name: "dark" }).tap();
  await page.locator("html.dark").waitFor();
  await page.keyboard.press("Escape");
  await button("More").tap();
  await page.getByRole("menuitem", { name: "Generate schedules" }).tap();
  await page.getByRole("dialog").getByText("Generate schedules").first().waitFor();
  await page.keyboard.press("Escape");
  await page.locator('button[aria-label="More"]:focus').waitFor();
  const seen = await page.evaluate(() => localStorage.getItem("sabaq.seen")!);
  await page.addInitScript(
    ([plans, sections]) => {
      if (sessionStorage.getItem("emptyPlan")) {
        return;
      }
      localStorage.setItem("sabaq", plans);
      localStorage.setItem("sabaq.seen", sections);
    },
    // The browser last saw this class an hour later than the catalog now lists it.
    [JSON.stringify(initial), seen.replaceAll('"a":540,"b":600', '"a":600,"b":660')],
  );
  await page.reload();
  const notice = page.getByRole("region", { name: "Plan changes" });
  await notice.getByText(/Time: was Mon 10:00 to 11:00, now Mon 09:00 to 10:00/).waitFor();
  assert.ok((await page.locator(".canvas").boundingBox())!.height > 300);
  assert.equal(await page.locator(".event[data-changed]").count(), 2);
  await button("Dismiss changes").click();
  await notice.waitFor({ state: "detached" });
  assert.equal(await page.locator(".event[data-changed]").count(), 0);
  await page.setViewportSize({ width: 1440, height: 960 });
  await button("Registration priority").click();
  await page.getByLabel("School", { exact: true }).selectOption("SCAI");
  await page.getByLabel("Primary program").selectOption("Computer Science");
  await page.getByLabel("Year of study").selectOption("3");
  await button("Show priorities").click();
  await page.getByRole("checkbox", { name: /Priority 1/ }).check();
  await button("Apply filter").click();
  const search = page.getByRole("combobox", { name: "Search courses" });
  const searchCatalog = page.getByRole("option", { name: "Search the course catalog" });
  await search.click();
  await page.getByRole("option", { name: /ANT 110.*P1/ }).waitFor();
  await search.fill("ANT");
  await page.getByRole("option", { name: /ANT 110.*P1/ }).waitFor();
  assert.equal(await searchCatalog.count(), 0);
  await search.fill("not a course");
  await page.getByText("No courses found").waitFor();
  assert.equal(await searchCatalog.count(), 0);
  await search.press("Escape");
  await button("Clear priority filter").click();
  course.priorities = ["SSH", "Computer Science", "", ""];
  await page.reload();
  await page.getByText("ANT 110 changed from P1 to P2").waitFor();
  await button("Dismiss priority changes").click();
  await page.reload();
  includeEconomics = true;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await button("Toggle Sidebar").first().tap();
  const catalogLink = page.getByRole("link", { name: "Catalog", exact: true });
  await catalogLink.tap({ trial: true });
  await button("Registration priority").tap();
  await page.getByRole("checkbox", { name: /Priority 2/ }).check();
  await page.getByRole("checkbox", { name: /Priority 3/ }).check();
  await button("Apply filter").tap();
  await search.tap();
  await page.getByRole("option", { name: /ANT 110.*P2/ }).waitFor();
  await page.getByRole("option", { name: /ECON 120.*P3/ }).tap();
  assert.equal(historyRequests, 0);
  await button("Course details").tap();
  const details = page.getByRole("dialog");
  for (const [name, href] of [
    [/Grade statistics on NuSpace/, "https://courses.nuspace.kz/stats?course=ECON+120"],
    [/Enrollment history on SeatWatch/, "https://seatwatch.fyi/courses/spring-2027/econ-120/"],
  ] as const) {
    const link = details.getByRole("link", { name });
    await link.tap({ trial: true });
    assert.equal(await link.getAttribute("href"), href);
    assert.equal(await link.getAttribute("target"), "_blank");
    assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
  }
  await page.getByRole("tab", { name: "Registration rules" }).tap();
  const myTier = details.locator("dt").filter({ hasText: "Priority 3" });
  await myTier.getByText("You", { exact: true }).waitFor();
  assert.deepEqual(await details.locator("dd strong").allTextContents(), ["SCAI"]);
  await page.setViewportSize({ width: 1280, height: 720 });
  assert.ok((await center(myTier)).x < (await center(details.locator("dd strong"))).x);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Escape");
  await button("Toggle Sidebar").first().tap();
  await button("My details").tap();
  assert.equal(await page.getByText("ANT 110 changed from P1 to P2").count(), 0);
  await button("Remove details").click();
  await page.waitForFunction(() => !localStorage.getItem("sabaq.priorities.spring-2027"));
  await page.route("http://localhost/changes", (route) =>
    route.fulfill({ path: fileURLToPath(new URL("../dist/index.html", import.meta.url)) }),
  );
  await page.route("**/api/changes/**", (route) => {
    const older = new URL(route.request().url()).searchParams.get("before");
    const item = older ? economics : course;
    const published = older ? "2026-12-15T00:00:00Z" : "2026-12-16T00:00:00Z";
    return route.fulfill({
      json: {
        updates: [
          {
            published,
            courses: [
              { id: item.id, before: older ? { ...item, title: "Old title" } : null, after: item },
            ],
          },
        ],
        next: older ? null : published,
      },
    });
  });
  await page.goto("http://localhost/changes");
  await button("Show older").waitFor();
  const history = page.getByRole("searchbox", { name: "Search course changes" });
  await history.fill("econ120");
  await page.getByRole("heading", { name: "ECON 120" }).waitFor();
  await history.fill("old title");
  await page.getByText("Old title").waitFor();
  await page.getByText("My courses", { exact: true }).click();
  await page.getByText("No matching changes").waitFor();
  await history.clear();
  await page.getByRole("heading", { name: "ANT 110" }).waitFor();
  await page.evaluate(() => {
    sessionStorage.setItem("emptyPlan", "true");
    localStorage.removeItem("sabaq");
  });
  await page.reload();
  await history.fill("econ120");
  await page.getByText("My courses", { exact: true }).click();
  await page.getByText("Add courses to a plan to see their changes here.").waitFor();
  assert.equal(await history.count(), 0);
  await page.getByText("All courses", { exact: true }).click();
  assert.equal(await history.inputValue(), "econ120");
  await page.route("http://localhost/privacy", (route) =>
    route.fulfill({ path: fileURLToPath(new URL("../dist/index.html", import.meta.url)) }),
  );
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("http://localhost/");
  await page.getByRole("link", { name: "Privacy" }).click();
  await page.getByRole("heading", { name: "Privacy" }).waitFor();

  // Planner search stays in the active term. Details match the full catalog.
  const prerequisite = "CSCI 152 Performance and Data Structures (489) (C- and above)";
  const { priorities, ...baseCourse } = course;
  const cs = {
    ...baseCourse,
    code: "CSCI 152",
    id: "CSCI152",
    title: "Performance and Data Structures",
    rules: [{ page: 1, context: "", fields: ["", "", "", ...priorities] }],
  };
  const rows = [
    {
      ...baseCourse,
      rules: [{ page: 1, context: "", fields: [prerequisite, "", "", ...priorities] }],
    },
    cs,
  ];
  await page.route("**/api/catalog/**", (route) => route.fulfill({ json: rows }));
  const settingsKey = "sabaq.priorities.spring-2027";
  await page.evaluate(
    ({ value, key }) => {
      localStorage.setItem("sabaq", JSON.stringify(value));
      localStorage.setItem(
        key,
        JSON.stringify({
          profile: { school: "SCAI", program: "Computer Science", year: 3, pending: false },
          seen: {},
        }),
      );
    },
    { value: initial, key: settingsKey },
  );
  const settings = () => page.evaluate((key) => localStorage.getItem(key), settingsKey);
  const semester = details.getByRole("combobox", { name: "Semester" });
  const rulesPanel = details.getByRole("tabpanel", { name: "Registration rules" });
  function courseLayout() {
    return Promise.all([
      layoutBox(details),
      layoutBox(details.getByRole("button", { name: /^Back\b/ })),
      layoutBox(details.getByRole("button", { name: /^Forward\b/ })),
      layoutBox(details.getByRole("button", { name: "Close" })),
      layoutBox(details.getByRole("heading").first()).then(([x, y]) => [x, y]),
      layoutBox(details.getByRole("tablist")),
    ]);
  }
  async function checkCsDetails() {
    const layout = await courseLayout();
    const requests = schedules.length;
    assert.equal(await semester.textContent(), "(Spring 2027)");
    await semester.click();
    await page.getByRole("option", { name: "Summer 2026" }).click();
    await details.getByRole("row", { name: /1L Adai Shomanov.*43\/90/ }).waitFor();
    assert.equal(schedules.length, requests + 1);
    assert.deepEqual(await courseLayout(), layout);
    assert.equal(
      await details.getByRole("link", { name: /Enrollment history/ }).getAttribute("href"),
      "https://seatwatch.fyi/courses/summer-2026/csci-152/",
    );
    await semester.click();
    await page.getByRole("option", { name: "Spring 2027" }).click();
    await details.getByText("Grace").waitFor();
    await details.getByRole("tab", { name: "Registration rules" }).click();
    await rulesPanel.locator("dt").filter({ hasText: "Priority 2" }).getByText("You").waitFor();
    assert.deepEqual(await courseLayout(), layout);
    await button("CSCI 235").click();
    await details
      .getByRole("tab", { name: "Registration rules (Fall 2026)", exact: true })
      .waitFor();
    await rulesPanel.getByText("Computer Science", { exact: true }).waitFor();
    assert.deepEqual(await courseLayout(), layout);
    await details.getByRole("tab", { name: "Sections" }).click();
    await details.getByRole("heading", { name: "Lectures" }).waitFor();
    await button("Back to CSCI 152").click();
    assert.deepEqual(await courseLayout(), layout);
    await button("Forward to CSCI 235").click();
    await details.getByRole("heading", { name: "Lectures" }).waitFor();
    assert.ok(await button("Forward").isDisabled());
    await button("Back to CSCI 152").click();
    await rulesPanel.waitFor();
  }
  const beforeDetails = historyRequests;
  await page.goto("http://localhost/");
  await page.locator(".course-row").click();
  assert.equal(historyRequests, beforeDetails);
  await button("Course details").click();
  await page.getByRole("tab", { name: "Registration rules" }).click();
  assert.equal(await details.locator("dd").first().textContent(), prerequisite);
  await button("CSCI 152").press("Enter");
  await details
    .locator('[tabindex="-1"]:focus')
    .filter({ hasText: /^CSCI 152$/ })
    .waitFor();
  await details.getByRole("button", { name: "ANT 110", exact: true }).waitFor();
  await button("CSCI 235").waitFor();
  await details.getByRole("tab", { name: "Registration rules", exact: true }).waitFor();
  assert.equal(await rulesPanel.getByText("Spring 2027", { exact: true }).count(), 0);
  assert.equal(historyRequests, beforeDetails + 1);
  assert.equal(schedules.length, 0);
  await details.getByRole("tab", { name: "Sections" }).click();
  await checkCsDetails();
  await button("Back to ANT 110").click();
  await button("CSCI 152").waitFor();
  await page.keyboard.press("Escape");

  const catalogSearch = page.getByRole("searchbox", { name: "Search catalog" });
  const beforeInstructorSearch = schedules.length;
  await search.fill("Grace");
  await page
    .getByRole("option", { name: /4L.*Grace/ })
    .first()
    .waitFor();
  await searchCatalog.click();
  assert.equal(await catalogSearch.inputValue(), "Grace");
  await button(/CSCI 152.*Spring 2027/).waitFor();
  assert.equal(schedules.length, beforeInstructorSearch);
  await page.goBack();

  await search.fill("CSCI");
  await searchCatalog.waitFor();
  await search.press("ArrowDown");
  await search.press("Enter");
  assert.equal(await catalogSearch.inputValue(), "CSCI");
  await button(/CSCI 235/).waitFor();
  await button(/CSCI 437.*Fall 2026/).click();
  assert.equal(await semester.textContent(), "(Fall 2026)");
  await details.getByRole("tab", { name: "Registration rules (Spring 2027)" }).click();
  await button("CSCI 333").waitFor();
  await button("ROBT 206").click();
  await rulesPanel.getByRole("button", { name: "CSCI 437" }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Back to planner" }).click();

  await search.fill("BIOL 488");
  await page.getByText("No courses found").waitFor();
  await searchCatalog.click();
  await button(/BIOL 488.*Requirements only/).click();
  await details.getByRole("heading", { name: "Registration rules (Spring 2027)" }).waitFor();
  await details.getByText("Priority 2").waitFor();
  assert.equal(await details.getByRole("tab").count(), 0);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Back to planner" }).click();
  await search.fill("ECON 318");
  await page.getByText("No courses found").waitFor();
  assert.deepEqual(await stored(), initial);
  const savedSettings = await settings();
  await searchCatalog.click();
  await button(/ECON 318.*Spring 2025/).waitFor();
  assert.equal(await catalogSearch.inputValue(), "ECON 318");
  await catalogSearch.press("Home");
  await catalogSearch.press("Delete");
  await catalogSearch.press("e");
  await page.waitForURL((url) => url.searchParams.get("q") === "eCON 318");
  await catalogSearch.clear();
  await page.waitForURL("http://localhost/catalog");
  await page.reload();
  assert.equal(await catalogSearch.inputValue(), "");
  await page.goBack();

  // The catalog can follow links across terms without changing the plan.
  await catalogLink.click();
  await page.getByRole("heading", { name: "Course catalog" }).waitFor();
  assert.equal(await catalogSearch.inputValue(), "");
  await page.getByRole("listitem").first().waitFor();
  await page.evaluate(() => window.scrollTo(0, 2400));
  await catalogSearch.fill("ECON");
  await page.waitForFunction(() => window.scrollY === 0);
  await catalogSearch.fill("performance and data");
  await button(/CSCI 152.*Spring 2027/).click();
  assert.ok(await button("Back").isDisabled());
  assert.ok(await button("Forward").isDisabled());
  await checkCsDetails();

  // Return to the same place in a long rules list, including via a reciprocal link.
  await page.setViewportSize({ width: 320, height: 720 });
  await semester.tap();
  await page.getByRole("option", { name: "Summer 2026" }).tap();
  await details.getByRole("tab", { name: "Registration rules" }).tap();
  await button("CSCI 281").scrollIntoViewIfNeeded();
  const scrollTop = await rulesPanel.evaluate((el) => el.scrollTop);
  assert.ok(scrollTop > 0);
  const mobileLayout = await courseLayout();
  await button("CSCI 281").tap();
  assert.ok(await button("Forward").isDisabled());
  assert.deepEqual(await courseLayout(), mobileLayout);
  await button("Back to CSCI 152").tap();
  assert.deepEqual(await courseLayout(), mobileLayout);
  assert.equal(await semester.textContent(), "(Summer 2026)");
  assert.equal(await rulesPanel.evaluate((el) => el.scrollTop), scrollTop);
  await button("Forward to CSCI 281").tap();
  await button("CSCI 152").tap();
  await button("CSCI 281").waitFor();
  assert.ok(await button("Back").isDisabled());
  assert.ok(await button("Forward").isDisabled());
  assert.equal(await rulesPanel.evaluate((el) => el.scrollTop), scrollTop);
  await page.keyboard.press("Escape");
  assert.equal(await catalogSearch.inputValue(), "performance and data");

  await catalogSearch.fill("not a course");
  await page.getByText("No matching courses").waitFor();
  await catalogSearch.fill("HST212");
  await button(/HST 212.*Requirements only/).tap();
  await details.getByRole("heading", { name: "Registration rules (Fall 2025)" }).waitFor();
  await details.getByRole("link", { name: /Grade statistics/ }).waitFor();
  assert.equal(await details.getByRole("tab").count(), 0);
  assert.equal(await details.getByRole("combobox").count(), 0);
  await page.keyboard.press("Escape");
  await catalogSearch.fill("ECON318");
  await button(/ECON 318.*Spring 2025/).tap();
  await details
    .getByRole("row", { name: /1L Rajarshi Bhowal.*09:00 to 10:15.*8.307.*31\/35/ })
    .waitFor();
  await details.getByText("Applied Econometrics / 6 ECTS / 3 US credits").waitFor();
  const compactLayout = await courseLayout();
  const [, lecturesTop] = await layoutBox(details.getByRole("heading", { name: "Lectures" }));
  assert.equal(await semester.textContent(), "(Spring 2025)");
  assert.equal(
    await details.getByRole("link", { name: /Grade statistics/ }).getAttribute("href"),
    "https://courses.nuspace.kz/stats?course=ECON+318",
  );
  const enrollment = details.getByRole("link", { name: /Enrollment history/ });
  assert.equal(
    await enrollment.getAttribute("href"),
    "https://seatwatch.fyi/courses/spring-2025/econ-318/",
  );
  await semester.tap();
  await page.getByRole("option", { name: "Spring 2024" }).tap();
  await details
    .getByRole("row", { name: /1L Rajarshi Bhowal.*12:00 to 13:15.*8.302.*34\/40/ })
    .waitFor();
  assert.equal(await enrollment.count(), 0);
  assert.deepEqual(await courseLayout(), compactLayout);
  assert.ok(await details.evaluate((el) => el.scrollWidth <= el.clientWidth));
  const rulesTab = details.getByRole("tab", {
    name: "Registration rules (Fall 2026)",
    exact: true,
  });
  await rulesTab.tap();
  assert.ok(
    await rulesTab.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const text = range.getBoundingClientRect();
      const tab = el.getBoundingClientRect();
      return (
        text.left >= tab.left &&
        text.right <= tab.right &&
        text.top >= tab.top &&
        text.bottom <= tab.bottom
      );
    }),
  );
  assert.equal(await rulesPanel.getByText("Fall 2026", { exact: true }).count(), 0);
  await details.getByText("Antirequisites").waitFor();
  const [, firstRuleTop] = await layoutBox(rulesPanel.locator("dt").first());
  assert.equal(firstRuleTop, lecturesTop);
  assert.deepEqual(await courseLayout(), compactLayout);
  await details.getByRole("tab", { name: "Sections" }).tap();
  assert.equal(await semester.textContent(), "(Spring 2024)");
  assert.equal(await semester.getAttribute("aria-expanded"), "false");
  await rulesTab.tap();
  await semester.tap();
  await page.getByRole("option", { name: "Spring 2025" }).tap();
  await details.getByRole("row", { name: /1L Rajarshi Bhowal.*09:00/ }).waitFor();
  assert.deepEqual(await courseLayout(), compactLayout);
  await page.keyboard.press("Escape");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.equal(await settings(), savedSettings);
  await page.getByRole("link", { name: "Back to planner" }).tap();
  await button("Toggle Sidebar").first().waitFor();
  assert.deepEqual(await stored(), initial);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
