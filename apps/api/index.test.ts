import { env, exports } from "cloudflare:workers";
import { applyD1Migrations } from "cloudflare:test";
import { expect, test, vi } from "vite-plus/test";
import { lifetime } from "@sabaq/shared";
declare global {
  namespace Cloudflare {
    interface Env {
      MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
    }
  }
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
  const url = "https://example.org/api/plans";
  const post = (sections: Array<string>) =>
    exports.default.fetch(url, {
      method: "POST",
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

test("adds current enrollment to the catalog", async () => {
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
  const [course] =
    await response.json<
      Array<{ priorities: Array<string>; sections: Array<ReturnType<typeof openSection>> }>
    >();
  expect(course.priorities).toEqual(["SoE", "", "SSH", ""]);
  expect(course.sections.map((s) => s.meetings[0].enrolled)).toEqual([23, 0]);
});
