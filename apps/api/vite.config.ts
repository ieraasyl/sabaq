import { resolve } from "node:path";
import { defineConfig } from "vite-plus";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
const file = (name: string) => resolve(import.meta.dirname, name);
export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: file("wrangler.jsonc") },
      miniflare: { bindings: { MIGRATIONS: await readD1Migrations(file("drizzle")) } },
    }),
  ],
});
