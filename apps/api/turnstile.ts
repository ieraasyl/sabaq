import type { Bindings } from "./bindings";

export function turnstileKeys(host: string, env: Bindings) {
  if (["localhost", "127.0.0.1", "[::1]"].includes(host)) {
    return {
      sitekey: "1x00000000000000000000AA",
      secret: "1x0000000000000000000000000000000AA",
      testing: true,
    };
  }
  const { TURNSTILE_SITE_KEY: sitekey, TURNSTILE_SECRET_KEY: secret } = env;
  const dummy = /^[123]x000000/;
  if (!sitekey || !secret || dummy.test(sitekey) || dummy.test(secret)) {
    return null;
  }
  return { sitekey, secret, testing: false };
}

export async function verified(
  host: string,
  keys: NonNullable<ReturnType<typeof turnstileKeys>>,
  token: string,
) {
  if (token.length > 2048) {
    return false;
  }
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret: keys.secret, response: token }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      return false;
    }
    const result = await response.json<{ success: boolean; hostname: string; action?: string }>();
    return (
      result.success === true &&
      (keys.testing
        ? result.hostname === "example.com"
        : result.hostname === host && result.action === "share")
    );
  } catch {
    return false;
  }
}

export async function tokenId(token: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(hash, 0, 16), (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}
