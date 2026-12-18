import { turnstileKeys, verified, tokenId } from "./turnstile";
import { dispatchCatalog } from "./dispatch";
import { share } from "./share";
import type { Bindings } from "./bindings";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { validator } from "hono/validator";
import { snapshot, lifetime, verificationDelayed } from "@sabaq/shared";
import type { Course, Rule, Problem } from "@sabaq/shared";
import { courseChange, visibleChange } from "@sabaq/shared/changes";
import type { CatalogUpdate } from "@sabaq/shared/changes";
const problem = (code: Problem["code"], message: string): Problem => ({ code, message });
const active = " FROM courses JOIN terms USING(term,version) WHERE term=?";
const updatesPerPage = 20;
// Allow for expiry deletes, catalog publication and 90 days of retained payloads.
const dailyShares = 6000;
const dailyPayloadBytes = 3_000_000;
const uuid = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
const unavailable = problem("server", "Sharing is unavailable. Please try again later.");
const invalid = problem("invalid", "Check the term, courses and selected sections.");
const app = new Hono<{ Bindings: Bindings }>()
  .basePath("/api")
  .use(
    "/plans",
    bodyLimit({
      maxSize: 16_384,
      onError: (c) => c.json(problem("large", "Plan exceeds 16 KB."), 413),
    }),
  )
  .get("/terms", async (c) =>
    c.json(
      (
        await c.env.DB.prepare(
          "SELECT term,version,stamp,checked,(SELECT max(published) FROM changes WHERE changes.term=terms.term) AS changed FROM terms ORDER BY stamp DESC",
        ).all<{
          term: string;
          version: string;
          stamp: string;
          checked: string | null;
          changed: string | null;
        }>()
      ).results.map((row) => ({
        ...row,
        delayed: verificationDelayed(row.term, row.checked ?? row.stamp, Date.now()),
      })),
    ),
  )
  .get("/catalog/:term", async (c) => {
    const term = c.req.param("term");
    const [rows, terms] = await c.env.DB.batch<{
      details: string;
      priorities: string | null;
      enrollment: string | null;
    }>([
      c.env.DB.prepare(
        `SELECT details, CASE WHEN json_array_length(rules)=1 AND json_array_length(rules,'$[0].fields')=7
          THEN json_extract(rules,'$[0].fields[3]','$[0].fields[4]','$[0].fields[5]','$[0].fields[6]')
          END AS priorities` +
          active +
          " ORDER BY id",
      ).bind(term),
      c.env.DB.prepare("SELECT enrollment FROM terms WHERE term=?").bind(term),
    ]);
    const enrolled = JSON.parse(terms.results[0]?.enrollment ?? "{}") as Record<string, number>;
    return c.json(
      rows.results.map((r) => {
        const course = JSON.parse(r.details) as Course;
        if (r.priorities) {
          course.priorities = JSON.parse(r.priorities) as Array<string>;
        }
        for (const section of course.sections) {
          const count = enrolled[course.id + "/" + section.id];
          for (const meeting of count === undefined ? [] : section.meetings) {
            meeting.enrolled = count;
          }
        }
        return course;
      }),
    );
  })
  .get("/rules/:term/:id", async (c) => {
    const rules = await c.env.DB.prepare("SELECT rules" + active + " AND id=?")
      .bind(c.req.param("term"), c.req.param("id"))
      .first<string>("rules");
    return c.json(JSON.parse(rules || "[]") as Array<Rule>);
  })
  .get(
    "/changes/:term",
    validator("query", ({ before }) => ({ before: String(before ?? "") })),
    async (c) => {
      const term = c.req.param("term");
      // Read one extra update to learn whether another page follows.
      const { results } = await c.env.DB.prepare(
        `SELECT course,version,previous,stamp,published,payload FROM changes
      WHERE term=?1 AND published IN (SELECT DISTINCT published FROM changes
        WHERE term=?1 AND published<?2 ORDER BY published DESC LIMIT ?3)
      ORDER BY published DESC,course`,
      )
        // "~" sorts after every timestamp, so the first page uses the same index range.
        .bind(term, c.req.valid("query").before || "~", updatesPerPage + 1)
        .all<Omit<CatalogUpdate, "courses"> & { course: string; payload: string }>();
      const updates: Array<CatalogUpdate> = [];
      let next: string | null = null;
      for (const { course, payload, ...update } of results) {
        const last = updates.at(-1)?.published;
        if (last !== update.published) {
          if (last && updates.length === updatesPerPage) {
            next = last;
            break;
          }
          updates.push({ ...update, courses: [] });
        }
        const change = visibleChange({ id: course, ...courseChange.parse(JSON.parse(payload)) });
        if (change) {
          updates.at(-1)!.courses.push(change);
        }
      }
      return c.json({ updates: updates.filter((update) => update.courses.length), next });
    },
  )
  .get("/turnstile", (c) => {
    const keys = turnstileKeys(new URL(c.req.url).hostname, c.env);
    return keys ? c.json({ sitekey: keys.sitekey }) : c.json(unavailable, 503);
  })
  .post("/plans", async (c) => {
    const ip = c.req.header("CF-Connecting-IP") || "local";
    const client = c.req.header("X-Sabaq-Client")?.toLowerCase() ?? "";
    // Check the client first so that one blocked browser cannot use up the shared network limit.
    if (
      !(await c.env.SHARES.limit({ key: uuid.test(client) ? client : ip })).success ||
      !(await c.env.SHARES_NETWORK.limit({ key: ip })).success
    ) {
      return c.json(problem("limited", "Try again in one minute."), 429);
    }
    const parsed = snapshot.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(invalid, 400);
    }
    const host = new URL(c.req.url).hostname;
    const keys = turnstileKeys(host, c.env);
    if (!keys) {
      return c.json(unavailable, 503);
    }
    const token = c.req.header("X-Turnstile-Token");
    if (!token) {
      return c.json(problem("invalid", "Reload the page to share."), 403);
    }
    if (!(await verified(host, keys, token))) {
      return c.json(problem("invalid", "Verification failed. Click Share to try again."), 403);
    }
    const { term, courses } = parsed.data;
    if (
      new Set(courses.map((x) => x.id)).size !== courses.length ||
      !(await c.env.DB.prepare("SELECT term FROM terms WHERE term=?").bind(term).first())
    ) {
      return c.json(invalid, 400);
    }
    if (courses.length) {
      const rows = await c.env.DB.prepare(
        "SELECT id,details" + active + " AND id IN (" + courses.map(() => "?").join(",") + ")",
      )
        .bind(term, ...courses.map((x) => x.id))
        .all<{ id: string; details: string }>();
      const lookup = new Map(rows.results.map((r) => [r.id, JSON.parse(r.details) as Course]));
      for (const item of courses) {
        const course = lookup.get(item.id);
        const components = item.sections.map(
          (id) => course?.sections.find((s) => s.id === id)?.component,
        );
        if (
          !course ||
          components.includes(undefined) ||
          new Set(components).size !== components.length
        ) {
          return c.json(invalid, 400);
        }
      }
    }
    // Siteverify can accept concurrent redemptions. Only test widgets reuse a fixed token.
    const id = keys.testing ? crypto.randomUUID().replaceAll("-", "") : await tokenId(token);
    const payload = JSON.stringify(parsed.data);
    const bytes = new TextEncoder().encode(payload).length;
    const now = Date.now();
    const day = Math.floor(now / 86_400_000);
    // D1 runs the batch as one transaction. Count only a successful insert.
    const [saved] = await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO plans(id,payload,expires)
         SELECT ?,?,? WHERE NOT EXISTS (
           SELECT 1 FROM share_usage WHERE day=? AND (created>=? OR bytes>?)
         ) ON CONFLICT(id) DO NOTHING RETURNING id`,
      ).bind(id, payload, now + lifetime, day, dailyShares, dailyPayloadBytes - bytes),
      c.env.DB.prepare(
        `INSERT INTO share_usage(day,created,bytes)
         SELECT ?,1,? WHERE changes()=1
         ON CONFLICT(day) DO UPDATE SET created=created+1, bytes=bytes+excluded.bytes`,
      ).bind(day, bytes),
    ]);
    if (!saved.results.length) {
      if (await c.env.DB.prepare("SELECT 1 FROM plans WHERE id=?").bind(id).first()) {
        return c.json(
          problem("invalid", "Verification already used. Click Share to try again."),
          403,
        );
      }
      return c.json(
        problem("limited", "Daily sharing limit reached. Try again after 05:00 Almaty time."),
        429,
      );
    }
    return c.json({ url: new URL("/s/" + id, c.req.url).href }, 201);
  })
  .get("/plans/:id", async (c) => {
    const id = c.req.param("id");
    if (!/^[a-f0-9]{32}$/.test(id)) {
      return c.json(problem("invalid", "Invalid share link."), 400);
    }
    const row = await c.env.DB.prepare("SELECT * FROM plans WHERE id=?")
      .bind(id)
      .first<{ expires: number; payload: string }>();
    if (!row) {
      return c.json(problem("missing", "Link not found or expired."), 404);
    }
    if (row.expires <= Date.now()) {
      return c.json(problem("expired", "This link has expired."), 410);
    }
    return c.json(snapshot.parse(JSON.parse(row.payload)), 200, { "Cache-Control": "no-store" });
  });
app.onError((_, c) => c.json(problem("server", "Service unavailable. Please retry."), 500));
app.notFound((c) => c.json(problem("missing", "Unknown endpoint."), 404));
export type AppType = typeof app;
export default {
  fetch(request: Request, env: Bindings, ctx: ExecutionContext) {
    if (new URL(request.url).pathname.startsWith("/s/")) {
      return share(request, env, ctx);
    }
    return app.fetch(request, env, ctx);
  },
  async scheduled(event: ScheduledController, env: Bindings) {
    if (event.cron === "12 2 * * *") {
      await env.DB.prepare("DELETE FROM plans WHERE expires<=?").bind(Date.now()).run();
    } else if (event.cron === "37 * * * *") {
      await dispatchCatalog(event.scheduledTime, env.CATALOG_DISPATCH_TOKEN);
    }
  },
};
