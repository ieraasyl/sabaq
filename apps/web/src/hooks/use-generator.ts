import { useEffect, useRef, useState } from "react";
import type { GenerationRequest, GenerationResult } from "@sabaq/shared/scheduling";

export function useGenerator() {
  const active = useRef<Worker | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  function stop() {
    active.current?.terminate();
    active.current = null;
  }
  useEffect(() => stop, []);
  function finish() {
    stop();
    setPending(false);
  }
  function run(request: GenerationRequest, receive: (result: GenerationResult | null) => void) {
    stop();
    setPending(true);
    setError("");
    function fail() {
      finish();
      setError("Could not generate schedules. Please try again.");
      receive(null);
    }
    try {
      const worker = new Worker(new URL("../workers/generator.worker.ts", import.meta.url), {
        type: "module",
      });
      active.current = worker;
      worker.onmessage = ({ data }: MessageEvent<GenerationResult>) => {
        if (active.current !== worker) {
          return;
        }
        finish();
        receive(data);
      };
      worker.onerror = worker.onmessageerror = () => {
        if (active.current === worker) {
          fail();
        }
      };
      worker.postMessage(request);
    } catch {
      fail();
    }
  }
  return { pending, error, run };
}
