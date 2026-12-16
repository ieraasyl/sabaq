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

const term = "spring-2027";
const course = {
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
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5000);
  // Serve the built app and its worker without a dev server or a database.
  await page.route("**/*", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith("/api/")) {
      return route.fulfill({ json: path.startsWith("/api/catalog/") ? [course] : [] });
    }
    const asset = path === "/" ? "index.html" : path.slice(1);
    return route.fulfill({ path: fileURLToPath(new URL("../dist/" + asset, import.meta.url)) });
  });
  await page.addInitScript(
    (value) => localStorage.setItem("sabaq", JSON.stringify(value)),
    initial,
  );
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
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
