# sabaq

See [README.md](README.md) for local setup. Run commands from the repository root unless specified otherwise.

## Workflow

- Use `vp` and `vpx`. Check package scripts and Vite tasks before choosing a command. `vp run dev` starts Vite on port 5173 and proxies `/api` to Wrangler on port 8787. `vp dev` starts Vite alone.
- Run `vp install` after pulling. If migrations changed, rerun `vp run migrate`. Use `vp env doctor` for toolchain problems.
- The Python project lives in `apps/catalog`. Run `uv sync --project apps/catalog --locked` after pulling dependency changes. From `apps/catalog`, use `uv add` for runtime dependencies and `uv add --dev` for development tools. Commit `pyproject.toml` and `uv.lock` together. Reserve `uvx` for standalone tools.
- Run `vp run ready` before committing. Inspect the generated diff after the build. For catalog changes, also run the [catalog checks](data/README.md#verify-changes).
- For planner changes, run `vp run test:browser` against the production build with local fixtures. Install Chromium once from `apps/web` with `vp exec playwright install chromium --only-shell`. Use `vp run bench:schedules` to time the solver against the checked-in reports.
- To preview the production build with local D1, stop the dev servers and run `vp run preview`. Open [localhost:8787](http://localhost:8787). Restart the preview after frontend changes.
- Use one-line Conventional Commits. Keep changes focused and review the staged diff.
- Never print or commit secrets. Keep migrations and imports local unless a production rollout is requested.
- Write [README.md](README.md) for students and visitors: what sabaq does, the live link, the local quickstart and the license. Put development, testing, deployment, secrets and Cloudflare setup in this file, and catalog operations in the [catalog guide](data/README.md).

## Code boundaries

- `packages/shared` owns plan validation, section selection, conflict detection, calendar layout and [priority matching](packages/shared/priorities.ts). Keep the workflow and the API on the same [registrar schedule](packages/shared/schedule.ts).
- [apps/api/index.ts](apps/api/index.ts) exports the Hono RPC type consumed by [the web client](apps/web/src/lib/api.ts). Return errors as `{ code, message }` and branch on `code`. Keep Worker bindings in [bindings.d.ts](apps/api/bindings.d.ts).
- Keep plan names, academic profiles and personal change notices in browser storage. Share links grant read access to frozen selections against the current term catalog for 90 days. Check expiry on every read. The daily Worker trigger removes expired shares.
- Only creating share links requires [Turnstile](apps/api/turnstile.ts). Loopback hosts use Cloudflare test keys, so local sharing and the Worker integration test need internet access. Unit and browser tests mock verification.
- Keep Python code in `apps/catalog/src/catalog` and pytest tests in `apps/catalog/tests`. Mark local Worker tests with `@pytest.mark.integration`.
- Keep the three registrar reports and their manifest together under `data/TERM`, outside public assets. Preserve course and section IDs across imports. Keep unavailable selections in local plans.
- Use TanStack file routes in `apps/web/src/routes`. Target Baseline Newly Available. Keep the absolute `/og.png` URL in [index.html](apps/web/index.html) aligned with the production hostname.
- Import tests from `vite-plus/test`. Use `exports.default.fetch()` from `cloudflare:workers` for Worker requests.
- Keep the rules for what counts as a change aligned between [the shared module](packages/shared/changes.ts) and the [importer](apps/catalog/src/catalog/importer.py).

## Regeneration

Edit the sources and commit the resulting generated files.

| Source change                            | Command                                                                                                                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Worker configuration                     | `vp run types`                                                                                                                                              |
| Drizzle schema                           | From `apps/api`, run `vpx drizzle-kit generate --dialect sqlite --schema schema.ts --out drizzle`. Review the SQL, then run `vp run migrate` from the root. |
| Routes, Tailwind classes or theme tokens | `vp run --filter @sabaq/web build` regenerates `routeTree.gen.ts` and `cn-tables.ts`                                                                        |

## Deployments

- [Pushes and pull requests](.github/workflows/release.yml) run checks. Successful pushes to `main` migrate production D1 and deploy [sabaq](https://sabaq.ieraasyl.workers.dev) using `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. The app serves `apps/web/dist`. The separate static catalog Worker serves only generated public JSON from the [catalog workflow](.github/workflows/catalog.yml).
- Deployment requires the Worker secrets listed in [wrangler.jsonc](apps/api/wrangler.jsonc). Set them from `apps/api` with `vpx wrangler secret put`. The Turnstile keys come from a Managed widget for the production hostname with pre-clearance off, and the site key is public. The [catalog guide](data/README.md#automatic-checks) covers the dispatch token.
- For a manual release, authenticate Wrangler to the same personal Cloudflare account with Workers Scripts and D1 edit permissions. Run `vp run ready`, review migration SQL, then run `vp run migrate:prod` and `vp run deploy`.
- App deployments leave the active catalog in place. Follow the [catalog guide](data/README.md) for first-time setup, updates and rollback. After deployment, check [the terms endpoint](https://sabaq.ieraasyl.workers.dev/api/terms) and open a new share URL directly.
