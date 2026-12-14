import { hc } from "hono/client";
import type { AppType } from "@sabaq/api";
import type { Problem } from "@sabaq/shared";

export const api = hc<AppType>("/").api;
export function failure(error: Problem) {
  return new Error(
    error.code === "expired" ? "This shared plan expired after 90 days." : error.message,
  );
}
