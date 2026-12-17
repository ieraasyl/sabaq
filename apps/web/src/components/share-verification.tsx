import { useEffect, useEffectEvent, useRef, useState } from "react";
import { api } from "@/lib/api";

interface Turnstile {
  render(
    mount: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      retry: "never";
      size: "flexible" | "compact";
      callback: (token: string) => void;
      "error-callback": () => void;
      "timeout-callback": () => void;
    },
  ): string;
  remove(id: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

export function ShareVerification({ finish }: { finish: (token?: string) => void }) {
  const [checking, setChecking] = useState(true);
  const mount = useRef<HTMLDivElement>(null);
  const complete = useEffectEvent(finish);
  useEffect(() => {
    let done = false;
    let widget: string | undefined;
    const script = document.createElement("script");
    function settle(token?: string) {
      if (!done) {
        done = true;
        complete(token);
      }
    }
    const fail = () => settle();
    let timer = window.setTimeout(fail, 15_000);
    async function start() {
      const response = await api.turnstile.$get();
      if (!response.ok) {
        return fail();
      }
      const { sitekey } = await response.json();
      if (done) {
        return;
      }
      if (!window.turnstile) {
        await new Promise<void>((resolve, reject) => {
          script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
          script.onload = () => resolve();
          script.onerror = () => reject(Error("Turnstile blocked"));
          document.head.insertBefore(script, null);
        });
      }
      if (done || !mount.current || !window.turnstile) {
        return;
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(fail, 120_000);
      widget = window.turnstile.render(mount.current, {
        sitekey,
        action: "share",
        size: mount.current.clientWidth < 300 ? "compact" : "flexible",
        retry: "never",
        callback: settle,
        "error-callback": fail,
        "timeout-callback": fail,
      });
      setChecking(false);
    }
    void start().catch(fail);
    return () => {
      done = true;
      window.clearTimeout(timer);
      if (widget) {
        window.turnstile?.remove(widget);
      }
      if (!window.turnstile) {
        script.remove();
      }
    };
  }, []);
  return (
    <>
      {checking && <span role="status">Checking...</span>}
      <div ref={mount} tabIndex={0} />
    </>
  );
}
