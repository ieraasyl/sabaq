import { queryOptions } from "@tanstack/react-query";
import type { Course, Rule } from "@sabaq/shared";
import { verificationDelayed } from "@sabaq/shared";
import { catalogCourses, catalogStatus } from "@sabaq/shared/catalog";
import { api } from "./api";

export type CatalogInfo = {
  version: string;
  stamp: string;
  checked: string | null;
  changed: string | null;
  delayed: boolean;
};

type Catalog = {
  info?: CatalogInfo;
  courses: Array<Course>;
  rules: Record<string, Array<Rule>>;
  asset?: string;
};

const origin =
  (import.meta.env.VITE_CATALOG_ORIGIN as string | undefined) ??
  (location.hostname === "sabaq.ieraasyl.workers.dev"
    ? "https://sabaq-catalog.ieraasyl.workers.dev"
    : "");

async function download(url: string, timeout = 10_000) {
  const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(timeout) });
  if (!response.ok) {
    throw Error("Catalog download failed");
  }
  return response;
}

function catalogData(rows: Array<Course & { rules: Array<Rule> }>) {
  const rules = Object.fromEntries(rows.map((c) => [c.id, c.rules]));
  const courses = rows.map(({ rules: entries, ...course }) => {
    const fields = entries.length === 1 ? entries[0].fields : undefined;
    return fields?.length === 7 ? { ...course, priorities: fields.slice(3) } : course;
  });
  return { courses, rules };
}

async function downloadCourses(asset: string) {
  const file = await download(origin + "/objects/" + asset + ".json");
  const bytes = await file.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("") !== asset) {
    throw Error("Catalog checksum mismatch");
  }
  return catalogData(catalogCourses.parse(JSON.parse(new TextDecoder().decode(bytes))));
}

async function publicCatalog(term: string, previous?: Catalog): Promise<Catalog> {
  // Fall back promptly on first load, but allow slow refreshes and full course downloads.
  const url = origin + "/v1/" + encodeURIComponent(term) + ".json";
  const response = await download(url, previous ? undefined : 2500);
  const status = catalogStatus.parse(await response.json());
  if (status.term !== term) {
    throw Error("Unexpected catalog term");
  }
  const { asset, version, stamp, changed, checked, enrollment } = status;
  const info = {
    version,
    stamp,
    checked,
    changed,
    delayed: verificationDelayed(term, checked ?? stamp, Date.now()),
  };

  const { courses, rules } = previous?.asset === asset ? previous : await downloadCourses(asset);
  // Replace all counts together, including numbers that have become unavailable.
  return {
    info,
    asset,
    rules,
    courses: courses.map((course) => ({
      ...course,
      sections: course.sections.map((section) => ({
        ...section,
        meetings: section.meetings.map((m) => ({
          ...m,
          enrolled: enrollment[course.id + "/" + section.id] ?? null,
        })),
      })),
    })),
  };
}

async function apiCatalog(term: string, previous?: Catalog): Promise<Catalog> {
  const response = await api.terms.$get();
  if (!response.ok) {
    throw Error("Unable to load catalog dates");
  }
  const info = (await response.json()).find((row) => row.term === term);
  if (
    info &&
    previous?.info?.version === info.version &&
    previous.info.checked === info.checked &&
    previous.info.stamp === info.stamp
  ) {
    return { ...previous, info };
  }
  const catalog = await api.catalog[":term"].$get({ param: { term } });
  if (!catalog.ok) {
    throw Error("Unable to load courses");
  }
  return { info, ...catalogData(await catalog.json()) };
}

// Spread checks from tabs opened at the same time, keeping the five-minute freshness bound.
const interval = 300_000 - Math.floor(Math.random() * 30_000);
export function catalogQuery(term: string) {
  return queryOptions({
    queryKey: ["catalog", term],
    refetchInterval: interval,
    retryDelay: () => 750 + Math.random() * 1000,
    queryFn: async ({ client, queryKey }) => {
      const previous = client.getQueryData<Catalog>(queryKey);
      if (!origin) {
        return apiCatalog(term, previous);
      }
      try {
        return await publicCatalog(term, previous);
      } catch (error) {
        // Never turn a failed refresh into a wave of full D1 reads. Keep the
        // validated snapshot, retry with jitter and show a warning if still offline.
        if (previous?.asset) {
          throw error;
        }
        // Keep cold starts working during rollout or when the asset host is blocked.
        return apiCatalog(term, previous);
      }
    },
  });
}
