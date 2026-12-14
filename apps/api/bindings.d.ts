import "./worker-configuration.d.ts";
export type Bindings = Pick<Cloudflare.Env, "DB" | "SHARES" | "ASSETS">;
