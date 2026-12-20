import { env, exports } from "cloudflare:workers";
import { applyD1Migrations, createExecutionContext } from "cloudflare:test";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { lifetime } from "@sabaq/shared";
import worker from "./index";
declare global {
  namespace Cloudflare {
    interface Env {
      MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
    }
  }
}
afterEach(() => vi.unstubAllGlobals());

const tokenHeader = { "X-Turnstile-Token": "XXXX.DUMMY.TOKEN.XXXX" };
function mockTurnstile() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ success: true, hostname: "example.com" })),
  );
}

test("immutable snapshots validate components and expire exactly at 90 days", async () => {
  await applyD1Migrations(env.DB, env.MIGRATIONS);
  await env.DB.exec("INSERT INTO terms(term,version,stamp) VALUES ('term','v','date')");
  await env.DB.prepare("INSERT INTO courses VALUES ('term','v','ANT110',?,'[]')")
    .bind(
      JSON.stringify({
        id: "ANT110",
        code: "ANT 110",
        sections: [
          { id: "1L", component: "L", meetings: [{ day: "M", a: 540, b: 600 }] },
          { id: "2L", component: "L" },
        ],
      }),
    )
    .run();
  const terms = await exports.default.fetch("https://example.org/api/terms");
  expect(await terms.json()).toEqual([
    { term: "term", version: "v", stamp: "date", checked: null, changed: null, delayed: false },
  ]);
  mockTurnstile();
  const url = "http://localhost/api/plans";
  const post = (sections: Array<string>) =>
    exports.default.fetch(url, {
      method: "POST",
      headers: tokenHeader,
      body: JSON.stringify({ term: "term", courses: [{ id: "ANT110", sections }] }),
    });
  expect((await post(["1L", "2L"])).status).toBe(400);
  expect((await post(["missing"])).status).toBe(400);
  expect((await post([])).status).toBe(201);
  const now = Date.now();
  const date = vi.spyOn(Date, "now").mockReturnValue(now);
  const response = await post(["1L"]);
  expect(response.status).toBe(201);
  const { url: href } = await response.json<{ url: string }>();
  const image = href + "/preview.png";
  expect(await (await exports.default.fetch(href)).text()).toContain(image);
  const preview = await exports.default.fetch(image);
  expect(preview.headers.get("Cache-Control")).toBe("no-store");
  expect(preview.headers.get("Content-Type")).toBe("image/png");
  const data = new DataView(await preview.arrayBuffer());
  expect(data.getUint32(16)).toBe(1200);
  expect(data.getUint32(20)).toBe(630);
  const read = () => exports.default.fetch(url + "/" + href.split("/").pop());
  expect((await exports.default.fetch(image)).headers.get("Cache-Control")).toBe("no-store");
  await env.DB.exec("UPDATE terms SET version='v2'");
  expect(await (await exports.default.fetch(image)).text()).toBe("default preview");
  await env.DB.exec("UPDATE terms SET version='v'");
  date.mockReturnValue(now + lifetime - 1);
  expect(await (await read()).json()).toEqual({
    term: "term",
    courses: [{ id: "ANT110", sections: ["1L"] }],
  });
  date.mockReturnValue(now + lifetime);
  expect((await read()).status).toBe(410);
  expect(await (await exports.default.fetch(href)).text()).not.toContain(image);
  expect(await (await exports.default.fetch(image)).text()).toBe("default preview");
  date.mockRestore();
});

const readChanges = async (query = "") =>
  (await exports.default.fetch("https://example.org/api/changes/paged" + query)).json<{
    updates: Array<{ published: string; courses: Array<{ id: string }> }>;
    next: string | null;
  }>();

test("groups catalog changes into pages of updates, newest first", async () => {
  await applyD1Migrations(env.DB, env.MIGRATIONS);
  const side = { code: "ANT 110", title: "Anthropology", us: 3, credits: 6, sections: [] };
  const insert = env.DB.prepare("INSERT INTO changes VALUES ('paged',?,?,'b','a','stamp',?)");
  const times = Array.from({ length: 21 }, (_, i) => new Date(i * 60_000).toISOString());
  await env.DB.batch(
    times.flatMap((time) =>
      ["ANT110", "BIOL110"].map((id) =>
        insert.bind(time, id, JSON.stringify({ before: null, after: side })),
      ),
    ),
  );
  const first = await readChanges();
  expect(first.updates.map((u) => u.published)).toEqual(times.slice(1).reverse());
  expect(first.updates[0].courses).toEqual([
    { id: "ANT110", before: null, after: side },
    { id: "BIOL110", before: null, after: side },
  ]);
  const second = await readChanges("?before=" + encodeURIComponent(first.next!));
  expect(second.updates.map((u) => u.published)).toEqual([times[0]]);
  expect(second.next).toBeNull();
});

const openSection = (id: string) => ({ id, component: "L", meetings: [{ enrolled: 0 }] });

test("returns full rules and replaces stale enrollment with current counts", async () => {
  await applyD1Migrations(env.DB, env.MIGRATIONS);
  await env.DB.prepare(
    "INSERT INTO terms(term,version,stamp,enrollment) VALUES ('seats','v','date',?)",
  )
    .bind(JSON.stringify({ "ANT110/1L": 23 }))
    .run();
  await env.DB.prepare("INSERT INTO courses VALUES ('seats','v','ANT110',?,?)")
    .bind(
      JSON.stringify({ id: "ANT110", sections: [openSection("1L"), openSection("2L")] }),
      JSON.stringify([{ fields: ["Math", "", "", "SoE", "", "SSH", ""] }]),
    )
    .run();
  const response = await exports.default.fetch("https://example.org/api/catalog/seats");
  const [course] = await response.json<
    Array<{
      rules: Array<{ fields: Array<string> }>;
      sections: Array<ReturnType<typeof openSection>>;
    }>
  >();
  expect(course.rules[0].fields).toEqual(["Math", "", "", "SoE", "", "SSH", ""]);
  expect(course.sections.map((s) => s.meetings[0].enrolled)).toEqual([23, null]);
});

test("leaves the update after a full page unparsed", async () => {
  await applyD1Migrations(env.DB, env.MIGRATIONS);
  const insert = env.DB.prepare("INSERT INTO changes VALUES ('extra',?,'ANT110','b','a','s',?)");
  const times = Array.from({ length: 21 }, (_, i) => new Date(i * 60_000).toISOString());
  const empty = JSON.stringify({ before: null, after: null });
  await env.DB.batch(times.map((time, i) => insert.bind(time, i ? empty : "{")));
  const response = await exports.default.fetch("https://example.org/api/changes/extra");
  expect(response.status).toBe(200);
  const { updates, next } = await response.json<{ updates: Array<unknown>; next: string }>();
  expect(updates).toHaveLength(20);
  expect(next).toBe(times[1]);
});

test("removes expired shares through the expiry index", async () => {
  await applyD1Migrations(env.DB, env.MIGRATIONS);
  const now = Date.now();
  const insert = env.DB.prepare("INSERT INTO plans VALUES (?,'{}',?)");
  await env.DB.batch([
    insert.bind("cleanup-old", now - 1),
    insert.bind("cleanup-now", now),
    insert.bind("cleanup-live", now + 60_000),
  ]);
  const date = vi.spyOn(Date, "now").mockReturnValue(now);
  await worker.scheduled({ cron: "12 2 * * *", scheduledTime: now, noRetry() {} }, env);
  date.mockRestore();
  const left = await env.DB.prepare("SELECT id FROM plans WHERE id LIKE 'cleanup-%'").all();
  expect(left.results).toEqual([{ id: "cleanup-live" }]);
  const plan = await env.DB.prepare("EXPLAIN QUERY PLAN DELETE FROM plans WHERE expires<=?")
    .bind(now)
    .all<{ detail: string }>();
  expect(plan.results[0].detail).toContain("plans_expires");
});

/** Counts in memory so that the test does not depend on where a minute starts. */
const limiter = (limit: number) => {
  const counts = new Map<string, number>();
  return {
    counts,
    limit({ key }: RateLimitOptions) {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return Promise.resolve({ success: count <= limit });
    },
  };
};

test("limits shares per browser with a higher limit per network", async () => {
  const SHARES = limiter(2);
  const SHARES_NETWORK = limiter(4);
  const post = async (ip: string, client?: string) => {
    const request = new Request("https://example.org/api/plans", {
      method: "POST",
      headers: { "CF-Connecting-IP": ip, ...(client && { "X-Sabaq-Client": client }) },
      body: "{}",
    });
    return (
      await worker.fetch(request, { ...env, SHARES, SHARES_NETWORK }, createExecutionContext())
    ).status;
  };
  const [a, b, c] = Array.from({ length: 3 }, () => crypto.randomUUID());
  // An empty plan passes the limits and then fails validation.
  expect([await post("campus", a), await post("campus", a.toUpperCase())]).toEqual([400, 400]);
  expect(await post("campus", a)).toBe(429);
  expect(SHARES_NETWORK.counts.get("campus")).toBe(2);
  expect([await post("campus", b), await post("campus", b)]).toEqual([400, 400]);
  expect(await post("campus", c)).toBe(429);
  // Clients without a valid ID share the limit of their address.
  expect([await post("legacy"), await post("legacy", "invalid")]).toEqual([400, 400]);
  expect(await post("legacy")).toBe(429);
});

test("caps daily share writes and bytes across clients without blocking reads", async ({
  onTestFinished,
}) => {
  await applyD1Migrations(env.DB, env.MIGRATIONS);
  await env.DB.exec("INSERT INTO terms(term,version,stamp) VALUES ('rush','v','date')");
  const day = Math.floor(Date.now() / 86_400_000) + 10;
  const date = vi.spyOn(Date, "now").mockReturnValue(day * 86_400_000);
  onTestFinished(() => {
    date.mockRestore();
  });
  const body = JSON.stringify({ term: "rush", courses: [] });
  mockTurnstile();
  const url = "http://localhost/api/plans";
  const post = () =>
    exports.default.fetch(url, {
      method: "POST",
      headers: { ...tokenHeader, "X-Sabaq-Client": crypto.randomUUID() },
      body,
    });
  await env.DB.prepare("INSERT INTO share_usage VALUES (?,5999,0)").bind(day).run();
  const result = await post();
  expect(result.status).toBe(201);
  const link = await result.json<{ url: string }>();
  expect((await post()).status).toBe(429);
  expect(
    await env.DB.prepare("SELECT created,bytes FROM share_usage WHERE day=?").bind(day).first(),
  ).toEqual({ created: 6000, bytes: body.length });
  await env.DB.prepare("UPDATE share_usage SET created=1, bytes=3000000 WHERE day=?")
    .bind(day)
    .run();
  expect((await post()).status).toBe(429);
  expect((await exports.default.fetch(url + "/" + link.url.split("/").pop())).status).toBe(200);
  date.mockReturnValue((day + 1) * 86_400_000);
  expect((await post()).status).toBe(201);
});

test("rotating browser IDs cannot bypass verification or replay a share token", async () => {
  const host = "sabaq.ieraasyl.workers.dev";
  const valid = { success: true, hostname: host, action: "share" };
  const verify = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ success: false }))
    .mockResolvedValueOnce(Response.json({ ...valid, hostname: "elsewhere.example" }))
    .mockResolvedValueOnce(Response.json({ ...valid, action: "other" }))
    .mockResolvedValueOnce(Response.json(valid))
    .mockResolvedValueOnce(
      Response.json({ success: false, "error-codes": ["timeout-or-duplicate"] }),
    )
    .mockRejectedValueOnce(Error("offline"));
  vi.stubGlobal("fetch", verify);
  await applyD1Migrations(env.DB, env.MIGRATIONS);
  await env.DB.exec("INSERT INTO terms(term,version,stamp) VALUES ('verify','v','date')");
  const bindings = { ...env, TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" };
  const prepare = vi.spyOn(env.DB, "prepare");
  const post = async (token: string, config = bindings) => {
    const request = new Request("https://" + host + "/api/plans", {
      method: "POST",
      headers: {
        "X-Sabaq-Client": crypto.randomUUID(),
        "CF-Connecting-IP": "campus",
        "X-Turnstile-Token": token,
      },
      body: JSON.stringify({ term: "verify", courses: [] }),
    });
    return (await worker.fetch(request, config, createExecutionContext())).status;
  };
  expect(
    await post("dummy", {
      ...bindings,
      TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
    }),
  ).toBe(503);
  expect(await post("dummy", { ...bindings, TURNSTILE_SITE_KEY: "" })).toBe(503);
  expect(await post("")).toBe(403);
  expect(verify).not.toHaveBeenCalled();
  for (const token of ["invalid", "other-host", "other-action"]) {
    expect(await post(token)).toBe(403);
  }
  expect(prepare).not.toHaveBeenCalled();
  expect(await post("once")).toBe(201);
  expect(prepare).toHaveBeenCalled();
  prepare.mockClear();
  expect(await post("once")).toBe(403);
  expect(await post("offline")).toBe(403);
  expect(prepare).not.toHaveBeenCalled();
  prepare.mockRestore();
});

test("concurrent successful verifications of one token create and count one share", async ({
  onTestFinished,
}) => {
  const day = Math.floor(Date.now() / 86_400_000) + 20;
  const date = vi.spyOn(Date, "now").mockReturnValue(day * 86_400_000);
  onTestFinished(() => {
    date.mockRestore();
  });
  const hostname = "sabaq.ieraasyl.workers.dev";
  const verify = vi.fn(async () => Response.json({ success: true, hostname, action: "share" }));
  vi.stubGlobal("fetch", verify);
  await applyD1Migrations(env.DB, env.MIGRATIONS);
  await env.DB.exec("INSERT INTO terms(term,version,stamp) VALUES ('race','v','date')");
  const bindings = { ...env, TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" };
  const body = JSON.stringify({ term: "race", courses: [] });
  const post = (token?: string) =>
    worker.fetch(
      new Request("https://" + hostname + "/api/plans", {
        method: "POST",
        headers: {
          "X-Sabaq-Client": crypto.randomUUID(),
          ...(token && { "X-Turnstile-Token": token }),
        },
        body,
      }),
      bindings,
      createExecutionContext(),
    );
  expect(await (await post()).json()).toEqual({
    code: "invalid",
    message: "Reload the page to share.",
  });
  const responses = await Promise.all(Array.from({ length: 5 }, () => post("same-token")));
  expect(verify).toHaveBeenCalledTimes(5);
  expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
  for (const response of responses) {
    if (response.status === 201) {
      expect((await response.json<{ url: string }>()).url).toMatch(/\/s\/[a-f0-9]{32}$/);
    } else {
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        code: "invalid",
        message: "Verification already used. Click Share to try again.",
      });
    }
  }
  expect(
    await env.DB.prepare("SELECT count(*) AS n FROM plans WHERE payload=?").bind(body).first(),
  ).toEqual({ n: 1 });
  expect(
    await env.DB.prepare("SELECT created,bytes FROM share_usage WHERE day=?").bind(day).first(),
  ).toEqual({ created: 1, bytes: body.length });
});
