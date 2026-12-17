/// <reference lib="es2024.promise" />
/// <reference types="node" />
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { meeting } from "../src/lib/meeting.fixture.ts";

// All hosts are intercepted. Exercise the production host selection without network access.
const app = "https://sabaq.ieraasyl.workers.dev";
const assets = "https://sabaq-catalog.ieraasyl.workers.dev";
const term = "spring-2027";
const course = {
  id: "ANT110",
  code: "ANT 110",
  title: "Anthropology",
  credits: 6,
  us: 3,
  sections: [{ id: "1L", component: "L", meetings: [{ ...meeting, enrolled: null }] }],
  rules: [{ context: "School", page: 1, fields: ["English", "", "", "SSH", "", "", ""] }],
};
const plan = { term, courses: [{ id: course.id, sections: ["1L"] }] };
const browser = await chromium.launch({ args: ["--host-resolver-rules=MAP * ~NOTFOUND"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(5000);
  await page.clock.install();
  const errors: Array<string> = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let count = 12,
    broken = false,
    missing = false;
  let objects = 0,
    checks = 0;
  let blocked = true,
    hung = false;
  const loadWidget = Promise.withResolvers<void>();
  const tokens: Array<string> = [];
  const calls: Array<string> = [];
  const shares: Array<{ client: string | undefined; body: unknown }> = [];
  await page.route("**/*", async (route) => {
    const request = route.request();
    const { origin, pathname } = new URL(request.url());
    if (origin === "https://challenges.cloudflare.com") {
      if (blocked) {
        return route.abort();
      }
      await loadWidget.promise;
      return route.fulfill({
        contentType: "application/javascript",
        body: `let serial = 0;
          window.turnstile = {
            render(container, options) {
              const id = String(++serial);
              const solve = () => options.callback("token-" + id);
              if (id === "1") {
                const frame = document.createElement("iframe");
                frame.title = options.size;
                frame.width = options.size === "compact" ? "150" : "300";
                frame.srcdoc = "<button>Verify</button>";
                frame.onload = () => frame.contentDocument.querySelector("button").onclick = solve;
                container.append(frame);
              } else queueMicrotask(solve);
              return id;
            },
            remove() {}
          };`,
      });
    }
    if (origin === assets) {
      const headers = { "Access-Control-Allow-Origin": "*" };
      const body = JSON.stringify([course]);
      const asset = createHash("sha256").update(body).digest("hex");
      if (pathname === "/v1/" + term + ".json") {
        checks++;
        if (hung) {
          return;
        }
        const stamp = new Date().toISOString();
        return route.fulfill({
          headers,
          json: {
            term,
            version: asset,
            asset,
            stamp,
            checked: stamp,
            changed: null,
            enrollment: { "ANT110/1L": count },
          },
        });
      }
      if (pathname === "/objects/" + asset + ".json") {
        objects++;
        if (missing) {
          return route.fulfill({ status: 404, headers });
        }
        return route.fulfill({
          headers,
          body: broken ? "[]" : body,
          contentType: "application/json",
        });
      }
    }
    if (origin !== app) {
      return route.abort();
    }
    if (pathname.startsWith("/api/")) {
      if (pathname === "/api/turnstile") {
        return route.fulfill({ json: { sitekey: "1x00000000000000000000AA" } });
      }
      calls.push(pathname);
      if (pathname === "/api/terms") {
        const stamp = new Date().toISOString();
        return route.fulfill({
          json: [{ term, stamp, checked: stamp, changed: null, version: "legacy", delayed: false }],
        });
      }
      if (pathname === "/api/catalog/" + term) {
        const { id, code, title, credits, us, sections } = course;
        const section = { ...sections[0], meetings: [{ ...meeting, enrolled: 7 }] };
        return route.fulfill({
          json: [{ id, code, title, credits, us, sections: [section] }],
        });
      }
      if (pathname === "/api/plans") {
        tokens.push(request.headers()["x-turnstile-token"]);
        shares.push({
          client: request.headers()["x-sabaq-client"],
          body: request.postDataJSON() as unknown,
        });
        return route.fulfill({ json: { url: app + "/s/" + "a".repeat(32) } });
      }
      return route.fulfill({ status: 500 });
    }
    const file = pathname === "/" ? "index.html" : pathname.slice(1);
    return route.fulfill({ path: fileURLToPath(new URL("../dist/" + file, import.meta.url)) });
  });
  await page.addInitScript(
    ({ plan }) =>
      localStorage.setItem(
        "sabaq",
        JSON.stringify({ plans: [{ ...plan, name: "Personal" }], active: 0 }),
      ),
    { plan },
  );
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText() {
          sessionStorage.setItem("copied", "yes");
          throw Error("Clipboard unavailable");
        },
      },
    });
  });
  await page.goto(app);
  const seats = (n: number) =>
    page
      .locator(".week .event")
      .filter({ hasText: n + "/40" })
      .first();
  await seats(12).waitFor();
  await page
    .getByRole("button", { name: /ANT 110 1L Enrolled/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Course details" }).click();
  await page.getByRole("tab", { name: "Registration rules" }).click();
  await page.getByText("English", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  // More than an hour of visible polling changes enrollment, never downloads a second object.
  for (let i = 0; i < 13; i++) {
    count++;
    await page.clock.fastForward(301_000);
    await seats(count).waitFor();
  }
  assert.equal(checks, 14);
  assert.equal(objects, 1);
  broken = true;
  course.sections[0].meetings[0].room = "New room";
  count++;
  await page.clock.fastForward(301_000);
  await page.getByText(/Catalog refresh failed/).waitFor();
  await seats(count - 1).waitFor();
  broken = false;
  await page.clock.fastForward(301_000);
  await seats(count).waitFor();
  await page.getByText(/Catalog refresh failed/).waitFor({ state: "hidden" });
  assert.deepEqual(calls, []);
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByText(/Verification failed/).waitFor();
  assert.equal(shares.length, 0);
  blocked = false;
  await page.setViewportSize({ width: 320, height: 720 });
  const share = page.getByRole("button", { name: "Share", exact: true });
  for (let i = 0; i < 2; i++) {
    await share.click();
    if (i === 0) {
      await page.getByText("Checking...", { exact: true }).waitFor();
      loadWidget.resolve();
      const frame = page.frameLocator('iframe[title="compact"]');
      const verify = frame.getByRole("button", { name: "Verify" });
      await verify.waitFor();
      await page.getByRole("button", { name: "Close", exact: true }).focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      assert.ok(await verify.evaluate((button) => button === document.activeElement));
      await page.keyboard.press("Enter");
    }
    await page.getByLabel("Share link").waitFor();
    await page.getByText("Press Copy to copy the link.").waitFor();
    await page.keyboard.press("Escape");
  }
  assert.deepEqual(tokens, ["token-1", "token-2"]);
  assert.match(shares[0].client ?? "", /^[a-f\d-]{36}$/);
  assert.deepEqual(shares[0].body, plan);
  assert.deepEqual(shares[1], shares[0]);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.evaluate(() => sessionStorage.removeItem("copied"));
  for (const status of [201, 403]) {
    const release = Promise.withResolvers<void>();
    await page.route(
      "**/api/plans",
      async (route) => {
        await release.promise;
        const json =
          status === 201
            ? { url: app + "/s/" + "b".repeat(32) }
            : { code: "invalid", message: "Late error" };
        await route.fulfill({ status, json });
      },
      { times: 1 },
    );
    const sent = page.waitForRequest("**/api/plans");
    await share.click();
    await sent;
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    const finished = page.waitForEvent(
      "requestfinished",
      (request) => request.url() === app + "/api/plans",
    );
    release.resolve();
    await finished;
    await page.clock.fastForward(100);
    assert.equal(await page.evaluate(() => sessionStorage.getItem("copied")), null);
    assert.equal(await page.getByText("Late error").count(), 0);
  }
  // A cold start can see a new manifest before the object reaches its location.
  missing = true;
  await page.reload();
  await seats(7).waitFor();
  missing = false;
  await page.clock.fastForward(301_000);
  await seats(count).waitFor();
  assert.deepEqual(calls, ["/api/plans", "/api/plans", "/api/terms", "/api/catalog/" + term]);
  // A stalled cold status request must reach the API within the five-second test timeout.
  hung = true;
  await page.reload({ waitUntil: "domcontentloaded" });
  await seats(7).waitFor();
  assert.deepEqual(calls.slice(-2), ["/api/terms", "/api/catalog/" + term]);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
