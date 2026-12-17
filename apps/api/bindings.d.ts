import "./worker-configuration.d.ts";
export type Bindings = Pick<
  Cloudflare.Env,
  "DB" | "SHARES" | "SHARES_NETWORK" | "ASSETS" | "CATALOG_DISPATCH_TOKEN"
>;
