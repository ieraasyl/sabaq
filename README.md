# sabaq

A weekly timetable planner for Nazarbayev University undergraduates. Plans autosave on this browser. A share URL grants read access for 90 days and contains a frozen set of selections against the current term catalog. Names stay local. Registration references and seat counts reflect the source snapshot.

## Local development

Use Vite+ 1.10.0, Node 26.15.0, pnpm 12.29.0 and Python 3.12 or 3.13. Run from the repository root.

```sh
vp install --frozen-lockfile
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
vp run verify spring-2027
vp run migrate
vp run import spring-2027
vp run dev
```

Open http://localhost:5173. Vite proxies /api to Wrangler on 8787. Both use local D1.

To preview the production frontend, stop `vp run dev` to free port 8787, then run `vp run preview`. Open http://localhost:8787. Wrangler serves the built frontend and API with local D1. Restart the preview to rebuild after frontend changes.

With `vp run dev` running, run the following checks in a second terminal. The Python test writes the Spring catalog twice and creates a local share.

```sh
vp run ready
.venv/bin/python scripts/test_catalog.py
```

The ready task runs formatting, type-aware lint and type checks, Vitest projects and recursive builds. Regenerate the Worker declarations with `vp run types` and the route tree and class merge tables with `vp run --filter @sabaq/web build`. Commit generated declarations and `apps/web/src/lib/cn-tables.ts` when they change. Generate migrations from apps/api with `vpx drizzle-kit generate --dialect sqlite --schema schema.ts --out drizzle` and review SQL before release.

The web build targets Baseline Newly Available. The static share preview at `/og.png` uses an illustrative schedule. Its absolute URL in `apps/web/index.html` should follow the production hostname.

## Catalog

Copy the three original files into data/TERM using schedule.xls, schedule.pdf and requirements.pdf. Follow the Spring manifest structure. Record original filenames, source timestamps with UTC offsets (null if unknown) and SHA-256 hashes. Use the printed snapshot timestamp when present. Keep these files private. Substitute the new lowercase term slug in the commands above and update the workflow release term.

The importer uses xlrd in tolerant mode because the workbook reports corruption. It compares normalized UG meetings against pdfplumber tables, expands combined weekdays and carries section context onto continuation rows. Field discrepancies stop publication. Spring 2027 reconciles 1,607 rows, 430 offerings, 52 online rows and 13 continuations. All offerings matched reference text. The five extra PDF records are BIOL 392 (p. 3), BIOL 470 and BIOL 488 (p. 4), WCS 362 (p. 8) and CSCI 437 (p. 32). Registration priorities are advisory. R means Thursday. Room cap labels refer to physical rooms.

Catalog keys use the first normalized course alias and the full section code within each term. A content hash isolates versions. The final SQL statement activates a complete version after row count and JSON checks. Reimports preserve share rows. Removed selections remain in local plans. Restore an older catalog by importing the previous verified files again.

## Production

The private repository runs checks on pushes and pull requests. Successful main pushes serialize releases to the personal Cloudflare account using CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in GitHub Actions. For a manual release authenticate Wrangler to the same account with Workers Scripts and D1 edit permissions. Review migration SQL first.

```sh
vp run ready
vp run migrate:prod
vp run import:prod spring-2027
vp run deploy
```

Only apps/web/dist is served as static assets. Check /api/terms and open a new share URL directly after deployment. The daily Worker trigger removes expired snapshots. The API checks expiry on every read.
