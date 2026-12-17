import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { gzipSync } from "node:zlib";
import { catalogCourses, catalogStatus } from "../packages/shared/catalog.ts";
import { schedule } from "../packages/shared/schedule.ts";

// Fixed loopback target. Do not follow redirects or accept a production host.
const base = "http://127.0.0.1:8791";
async function read(path: string) {
  const res = await fetch(base + path, { redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (!res.ok || res.headers.get("access-control-allow-origin") !== "*") {
    throw Error("Expected public JSON from the local catalog Worker");
  }
  return Buffer.from(await res.arrayBuffer());
}
const path = "/v1/" + schedule.term + ".json";
const status = await read(path);
const { asset } = catalogStatus.parse(JSON.parse(status.toString()));
const file = "/objects/" + asset + ".json";
const body = await read(file);
if (createHash("sha256").update(body).digest("hex") !== asset) {
  throw Error("Catalog checksum mismatch");
}
const courses = catalogCourses.parse(JSON.parse(body.toString()));
process.stdout.write(
  `${courses.length} courses, gzip bytes: ${gzipSync(status).length} status, ${gzipSync(body).length} catalog\n`,
);

async function arrival() {
  const current = catalogStatus.parse(JSON.parse((await read(path)).toString()));
  if (current.asset !== asset || (await read(file)).length !== body.length) {
    throw Error("Catalog changed during test");
  }
}
for (const [rate, count] of [
  [50, 3000],
  [100, 1000],
  [250, 1000],
]) {
  const jobs = [];
  const elapsed: Array<number> = [];
  async function measure(due: number) {
    try {
      await arrival();
      elapsed.push(performance.now() - due);
    } catch {
      errors++;
    }
  }
  const start = performance.now();
  let errors = 0;
  for (let i = 0; i < count; i++) {
    const due = start + (i * 1000) / rate;
    const delay = due - performance.now();
    if (delay > 0) {
      await sleep(delay);
    }
    // Arrivals are independently scheduled, regardless of response time.
    // oxlint-disable-next-line unicorn/prefer-top-level-await
    jobs.push(measure(due));
  }
  await Promise.all(jobs);
  elapsed.sort((a, b) => a - b);
  const ms = [0.5, 0.95, 0.99].map((p) => elapsed[Math.ceil(elapsed.length * p) - 1]?.toFixed(2));
  process.stdout.write(
    `${count} arrivals at ${rate}/s, ${errors} errors, p50/p95/p99 ms: ${ms.join("/")}\n`,
  );
  if (errors) {
    process.exitCode = 1;
    break;
  }
}
