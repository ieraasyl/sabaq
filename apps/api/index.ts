import { dispatchCatalog } from "./dispatch";
import { share } from "./share";
import type { Bindings } from "./bindings";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { validator } from "hono/validator";
import { snapshot, lifetime, verificationDelayed } from "@sabaq/shared";
import type { Course, Rule, Problem } from "@sabaq/shared";
import { courseChange } from "@sabaq/shared/changes";
import type { CatalogUpdate } from "@sabaq/shared/changes";
const problem = (code: Problem["code"], message: string): Problem => ({ code, message });
const active = " FROM courses JOIN terms USING(term,version) WHERE term=?";
const updatesPerPage = 20;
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
        WHERE term=?1 AND (?2='' OR published<?2) ORDER BY published DESC LIMIT ?3)
      ORDER BY published DESC,course`,
      )
        .bind(term, c.req.valid("query").before, updatesPerPage + 1)
        .all<Omit<CatalogUpdate, "courses"> & { course: string; payload: string }>();
      const updates: Array<CatalogUpdate> = [];
      for (const { course, payload, ...update } of results) {
        if (updates.at(-1)?.published !== update.published) {
          updates.push({ ...update, courses: [] });
        }
        updates.at(-1)!.courses.push({ id: course, ...courseChange.parse(JSON.parse(payload)) });
      }
      const page = updates.slice(0, updatesPerPage);
      return c.json({
        updates: page,
        next: updates.length > updatesPerPage ? page.at(-1)!.published : null,
      });
    },
  )
  .post("/plans", async (c) => {
    if (!(await c.env.SHARES.limit({ key: c.req.header("CF-Connecting-IP") || "local" })).success) {
      return c.json(problem("limited", "Try again in one minute."), 429);
    }
    const parsed = snapshot.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(invalid, 400);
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
    const id = crypto.randomUUID().replaceAll("-", "");
    await c.env.DB.prepare("INSERT INTO plans VALUES(?,?,?)")
      .bind(id, JSON.stringify(parsed.data), Date.now() + lifetime)
      .run();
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
