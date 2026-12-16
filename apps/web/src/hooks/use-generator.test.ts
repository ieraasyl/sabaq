import { beforeEach, expect, test, vi } from "vite-plus/test";
import { act, renderHook } from "@testing-library/react";
import type { GenerationRequest, GenerationResult } from "@sabaq/shared/scheduling";
import { useGenerator } from "./use-generator";

class FakeWorker {
  onmessage?: (event: { data: GenerationResult }) => void;
  onerror?: () => void;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() {
    workers.push(this);
  }
}
const request: GenerationRequest = { plan: { term: "spring-2027", courses: [] }, catalog: [] };
const result: GenerationResult = { count: 0, counts: {}, results: [], exhaustive: true };
let workers: Array<FakeWorker>;
beforeEach(() => {
  workers = [];
  vi.stubGlobal("Worker", FakeWorker);
});

test("only the latest search reports, and its worker is released", () => {
  const { result: hook } = renderHook(useGenerator);
  const first = vi.fn();
  const second = vi.fn();
  act(() => hook.current.run(request, first));
  act(() => hook.current.run(request, second));
  expect(workers[0].terminate).toHaveBeenCalledOnce();
  expect(workers[1].postMessage).toHaveBeenCalledWith(request);
  act(() => workers[0].onmessage?.({ data: result }));
  act(() => workers[0].onerror?.());
  expect(first).not.toHaveBeenCalled();
  expect(hook.current).toMatchObject({ pending: true, error: "" });
  act(() => workers[1].onmessage?.({ data: result }));
  expect(second).toHaveBeenCalledExactlyOnceWith(result);
  expect(workers[1].terminate).toHaveBeenCalledOnce();
  expect(hook.current.pending).toBe(false);
});

test("failures clear the result and the next search clears the error", () => {
  const { result: hook } = renderHook(useGenerator);
  const receive = vi.fn();
  act(() => hook.current.run(request, receive));
  act(() => workers[0].onerror?.());
  expect(receive).toHaveBeenCalledExactlyOnceWith(null);
  expect(hook.current).toMatchObject({ pending: false, error: expect.stringMatching(/try again/) });
  act(() => hook.current.run(request, receive));
  expect(hook.current).toMatchObject({ pending: true, error: "" });
});

test("reports browsers that cannot start a worker", () => {
  vi.stubGlobal("Worker", undefined);
  const { result: hook } = renderHook(useGenerator);
  const receive = vi.fn();
  act(() => hook.current.run(request, receive));
  expect(receive).toHaveBeenCalledExactlyOnceWith(null);
  expect(hook.current.error).not.toBe("");
});

test("unmounting stops the search", () => {
  const { result: hook, unmount } = renderHook(useGenerator);
  act(() => hook.current.run(request, vi.fn()));
  unmount();
  expect(workers[0].terminate).toHaveBeenCalledOnce();
});
