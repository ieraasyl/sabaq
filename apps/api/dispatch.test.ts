import { afterEach, expect, test, vi } from "vite-plus/test";
import { dispatchCatalog } from "./dispatch";

const peak = Date.parse("2026-12-15T01:37:00+05:00");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("dispatches main without approval only for due registrar slots", async () => {
  const request = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", request);
  await dispatchCatalog(Date.parse("2026-12-25T01:37:00+05:00"), "test");
  expect(request).not.toHaveBeenCalled();
  await expect(dispatchCatalog(peak, "")).rejects.toThrow("Missing");
  await dispatchCatalog(peak, "test");
  expect(request).toHaveBeenCalledExactlyOnceWith(
    "https://api.github.com/repos/ieraasyl/sabaq/actions/workflows/catalog.yml/dispatches",
    expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ Authorization: "Bearer test" }),
      body: JSON.stringify({ ref: "main" }),
    }),
  );
});

test("retries network and temporary GitHub failures with a bounded backoff", async () => {
  vi.useFakeTimers();
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", request);
  const dispatch = dispatchCatalog(peak, "test");
  await vi.advanceTimersByTimeAsync(3000);
  await dispatch;
  expect(request).toHaveBeenCalledTimes(3);
});

test.each([
  [401, 1],
  [503, 3],
])("reports HTTP %i after %i attempts", async (status, attempts) => {
  vi.useFakeTimers();
  const request = vi.fn().mockResolvedValue(new Response(null, { status }));
  vi.stubGlobal("fetch", request);
  const failed = expect(dispatchCatalog(peak, "test")).rejects.toThrow(String(status));
  await vi.advanceTimersByTimeAsync(3000);
  await failed;
  expect(request).toHaveBeenCalledTimes(attempts);
});
