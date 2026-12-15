import { scheduled } from "@sabaq/shared";

const endpoint =
  "https://api.github.com/repos/ieraasyl/sabaq/actions/workflows/catalog.yml/dispatches";

export async function dispatchCatalog(slot: number, token: string) {
  if (!scheduled(slot)) {
    return;
  }
  if (!token) {
    throw new Error("Missing CATALOG_DISPATCH_TOKEN");
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "User-Agent": "sabaq-catalog",
        "Content-Type": "application/json",
        Accept: "application/vnd.github+json",
      },
      body: JSON.stringify({ ref: "main" }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (response?.ok) {
      return;
    }

    const status = response?.status;
    const transient = !status || status >= 500 || status === 408 || status === 429;
    const delay = Math.max(2 ** attempt, Number(response?.headers.get("Retry-After") ?? 0));
    if (!transient || attempt === 2 || !Number.isFinite(delay) || delay > 60) {
      throw new Error(`Catalog dispatch failed: ${status ?? "network error"}`);
    }
    await new Promise((resolve) => {
      setTimeout(resolve, delay * 1000);
    });
  }
}
