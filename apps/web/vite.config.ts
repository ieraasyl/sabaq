import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import browserslistToEsbuild from "browserslist-to-esbuild";
import { cn } from "cn/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({
  test: { environment: "jsdom", setupFiles: [resolve(import.meta.dirname, "test/setup.ts")] },
  server: { port: 5173, strictPort: true, proxy: { "/api": "http://localhost:8787" } },
  build: {
    target: browserslistToEsbuild("baseline newly available"),
    modulePreload: { polyfill: false },
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "framework",
              test: /node_modules[\\/](react|react-dom|scheduler|@tanstack)[\\/]/,
            },
          ],
        },
      },
    },
  },
  plugins: [
    tanstackRouter({
      target: "react",
      routesDirectory: resolve(import.meta.dirname, "src/routes"),
      generatedRouteTree: resolve(import.meta.dirname, "src/routeTree.gen.ts"),
    }),
    react(),
    tailwindcss(),
    cn({
      cwd: import.meta.dirname,
      content: ["src/**/*.{ts,tsx}"],
      out: "src/lib/cn-tables.ts",
    }),
  ],
  resolve: {
    alias: [
      { find: /^cn$/, replacement: resolve(import.meta.dirname, "src/lib/utils.ts") },
      { find: "@", replacement: resolve(import.meta.dirname, "src") },
    ],
  },
});
