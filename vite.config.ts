import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  test: { projects: ["apps/*", "packages/*"] },
  fmt: {
    ignorePatterns: [
      "**/routeTree.gen.ts",
      "**/cn-tables.ts",
      "**/worker-configuration.d.ts",
      ".agents/**",
      ".claude/**",
      "pnpm-lock.yaml",
      "data/history/*.json",
    ],
    sortTailwindcss: { stylesheet: "apps/web/src/index.css" },
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [
      ...(cloudflare.ignorePatterns ?? []),
      "**/routeTree.gen.ts",
      "**/cn-tables.ts",
      "**/worker-configuration.d.ts",
      ".agents/**",
      ".claude/**",
    ],
    options: { typeCheck: true },
    jsPlugins: [
      { name: "better-tailwindcss", specifier: "eslint-plugin-better-tailwindcss" },
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
    ],
    rules: {
      "better-tailwindcss/no-duplicate-classes": "error",
      "no-console": ["error", { allow: ["error"] }],
      "typescript/no-non-null-assertion": "off",
      "typescript/no-unsafe-type-assertion": "off",
      "vite-plus/prefer-vite-plus-imports": "error",
    },
  },
  run: {
    cache: { tasks: true, scripts: false },
  },
});
