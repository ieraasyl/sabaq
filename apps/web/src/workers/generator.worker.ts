import { solve } from "@sabaq/shared/scheduling";
import type { GenerationRequest } from "@sabaq/shared/scheduling";

self.onmessage = ({ data }: MessageEvent<GenerationRequest>) => {
  self.postMessage(solve(data));
};
