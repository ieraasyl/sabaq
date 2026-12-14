import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite-plus";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
const file = (name: string) => resolve(import.meta.dirname, name);
export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: file("wrangler.jsonc") },
      miniflare: {
        assets: { binding: "STATIC", directory: file("../web/public") },
        serviceBindings: {
          ASSETS(request) {
            return new Response(
              new URL(request.url).pathname === "/"
                ? readFileSync(file("../web/index.html"), "utf8")
                : "default preview",
              { headers: { "Content-Type": "text/html" } },
            );
          },
        },
        bindings: { MIGRATIONS: await readD1Migrations(file("drizzle")) },
      },
    }),
  ],
});
