import { expect, test, vi } from "vite-plus/test";
import { solve } from "@sabaq/shared/scheduling";
import type { GenerationRequest } from "@sabaq/shared/scheduling";
import "./generator.worker";

test("answers a request with the solver result", () => {
  const post = vi.spyOn(self, "postMessage").mockImplementation(() => {});
  const request: GenerationRequest = { plan: { term: "spring-2027", courses: [] }, catalog: [] };
  self.onmessage!(new MessageEvent("message", { data: request }));
  expect(post).toHaveBeenCalledExactlyOnceWith(solve(request));
  post.mockRestore();
});
