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
        sections: [
          { id: "1L", component: "L" },
          { id: "2L", component: "L" },
        ],
      }),
    )
    .run();
  const terms = await exports.default.fetch("https://example.org/api/terms");
  expect(await terms.json()).toEqual([
    { term: "term", stamp: "date", checked: null, delayed: false },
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
  const read = () => exports.default.fetch(url + "/" + href.split("/").pop());
  await env.DB.exec("UPDATE terms SET version='v2'");
  date.mockReturnValue(now + lifetime - 1);
  expect(await (await read()).json()).toEqual({
    term: "term",
    courses: [{ id: "ANT110", sections: ["1L"] }],
  });
  date.mockReturnValue(now + lifetime);
  expect((await read()).status).toBe(410);
  date.mockRestore();
});
