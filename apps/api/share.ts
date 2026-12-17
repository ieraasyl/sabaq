import type { Bindings } from "./bindings";
import { snapshot } from "@sabaq/shared";
import type { Course } from "@sabaq/shared";
import { png, scheduleSvg } from "./preview";

const rewrite = (content: string) => ({
  element(el: Element) {
    el.setAttribute("content", content);
  },
});

export async function share(request: Request, env: Bindings, ctx: ExecutionContext) {
  const url = new URL(request.url);
  const match = /^\/s\/([a-f0-9]{32})(\/preview\.png)?\/?$/.exec(url.pathname);
  const asset = (path: string) => env.ASSETS.fetch(new URL(path, url));
  if (!match) {
    return asset("/");
  }
  const [, id, image] = match;
  const row = await env.DB.prepare(
    "SELECT payload,expires,version FROM plans LEFT JOIN terms ON terms.term=json_extract(payload,'$.term') WHERE plans.id=?",
  )
    .bind(id)
    .first<{ payload: string; expires: number; version: string | null }>();
  if (!row || row.expires <= Date.now() || !row.version) {
    return asset(image ? "/og.png" : "/");
  }
  const plan = snapshot.parse(JSON.parse(row.payload));
  const path = "/s/" + id + "/preview.png";
  if (!image) {
    const page = await asset("/");
    const headers = new Headers(page.headers);
    headers.delete("etag");
    headers.set("Cache-Control", "no-store");
    return new HTMLRewriter()
      .on('meta[property="og:image"]', rewrite(new URL(path, url).href))
      .on(
        'meta[property="og:image:alt"]',
        rewrite("Weekly schedule for " + plan.term.replaceAll("-", " ")),
      )
      .transform(new Response(page.body, { headers }));
  }
  const key = new URL(path, url);
  key.searchParams.set("style", "3");
  key.searchParams.set("catalog", row.version);
  const cache = caches.default;
  const cached = await cache.match(key.href);
  if (cached) {
    return new Response(cached.body, {
      headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
    });
  }
  const rows = await env.DB.prepare(
    "SELECT details FROM courses WHERE term=? AND version=? AND id IN (SELECT json_extract(value,'$.id') FROM json_each(?,'$.courses'))",
  )
    .bind(plan.term, row.version, row.payload)
    .all<{ details: string }>();
  const svg = scheduleSvg(
    plan,
    rows.results.map((r) => JSON.parse(r.details) as Course),
  );
  if (!svg) {
    return asset("/og.png");
  }
  // A recoverable renderer failure should still leave a usable social card.
  const bytes = await png(svg).catch(() => null);
  if (!bytes) {
    return asset("/og.png");
  }
  ctx.waitUntil(
    cache.put(
      key.href,
      new Response(bytes, { headers: { "Cache-Control": "public, max-age=86400" } }),
    ),
  );
  return new Response(bytes, {
    headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
  });
}
