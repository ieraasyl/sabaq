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

Copy the three original files into data/TERM using schedule.xls, schedule.pdf and requirements.pdf. Follow the Spring manifest structure. Record original filenames, source timestamps with UTC offsets (null if unknown) and SHA-256 hashes. Use the printed snapshot timestamp when present. Keep these files private. Substitute the new lowercase term slug in the commands above and update the term, registrar ID and dates in [the sync schedule](packages/shared/schedule.ts), CI fixture checks and planner default.

The importer uses xlrd in tolerant mode because the workbook reports corruption. It compares normalized UG meetings against pdfplumber tables, expands combined weekdays and carries section context onto continuation rows. Field discrepancies stop publication. Spring 2027 reconciles 1,607 rows, 430 offerings, 52 online rows and 13 continuations. All offerings matched reference text. The five extra PDF records are BIOL 392 (p. 3), BIOL 470 and BIOL 488 (p. 4), WCS 362 (p. 8) and CSCI 437 (p. 32). Registration priorities are advisory. R means Thursday. Room cap labels refer to physical rooms.

Catalog keys use the first normalized course alias and the full section code within each term. A content hash isolates versions. The importer activates a complete version after row count and JSON checks. Reimports preserve share rows. Removed selections remain in local plans. Restore an older catalog by importing the previous verified files again.

## Registrar synchronization

The [catalog workflow](.github/workflows/catalog.yml) starts at minute 37 each hour and checks [the schedule](packages/shared/schedule.ts) before installing dependencies or contacting NU. All times below are in Almaty time (UTC+5).

| Spring 2027 period                          | Registrar checks              |
| ------------------------------------------- | ----------------------------- |
| Before December 15, 2026                    | 00:37, 06:37, 12:37 and 18:37 |
| December 15 through December 24 inclusive   | Hourly at minute 37           |
| December 25 until January 22, 2027 at 17:30 | 00:37, 06:37, 12:37 and 18:37 |
| After registration closes                   | Daily at 06:37                |

The sidebar warns after three missed scheduled checks and links to the registrar. Each check gets 15 minutes of grace. The API counts scheduled times across period boundaries using the last successful verification, falling back to the source timestamp for manual imports. The sidebar refreshes status every five minutes while visible.

Run the workflow manually on main with an empty approval input for an extra check. The scheduled workflow uses the existing Cloudflare secrets. The term must already exist in D1. App deployments apply migrations and leave catalog versions alone.

For a read-only comparison against the checked-in fixture, run the following from the repository root.

```sh
vp run sync spring-2027 --term-id 826
```

The [schedule page](https://registrar.nu.edu.kz/course-schedules) links the full PDF and XLS reports. The [requirements page](https://registrar.nu.edu.kz/course-requirements) links the undergraduate report with academiclevel=1. Check that all three links use the same termid before configuring another term.

1. The preparation step downloads the reports sequentially with a ten-second pause between requests, checks headings and hashes, and compares complete undergraduate meeting records with duplicate counts. It retries transient download or reconciliation failures after 30 and 60 seconds. Longer Retry-After instructions take precedence. Delays over three minutes stop the run. Each scheduled course must have exactly one requirements record.
2. The release step compares normalized data with active D1, ignoring report generation times and record order. The schedule timestamp must be within the last hour, with five minutes of clock skew allowed. Unchanged data advances only the checked time. Updated is the source timestamp of the active snapshot. The sidebar displays both in Almaty time.
3. Routine changes activate a new version only after row and JSON checks and a check that the previous version is still active. Existing plans and shares keep their selection IDs. After activation, D1 retains the active version and up to two distinct previous versions per term. Reimporting the active version leaves that history intact. History tracking starts with the active version at migration time.
4. Any course removal, removal of more than 2% of sections, changes beyond enrollment to more than 10% of sections, or rule changes affecting more than 10% of courses require review. Failed checks leave the last successful verification time intact.

### Review and recovery

A held sync fails visibly in Actions. Review the run summary and the private artifact containing changes.json, previous.json, catalog.json and the three reports with their manifest. Changed and held snapshots are retained for 30 days. Keep these artifacts private. Use GitHub Actions failure notifications for alerts.

To approve, run **Sync registrar catalog** on main with the review key from the held run. The job downloads and validates new reports and accepts the key only if both versions still match. If the key is stale, run a fresh check without approval. Approval cannot override extraction failures.

For rollback, pause the sync workflow, restore a verified private data/TERM directory from an earlier artifact or Git, verify the manifest and explicitly import that term into production. Confirm the result before resuming scheduled checks. A manual import clears the checked time until the next successful sync.

## Production

The private repository runs checks on pushes and pull requests. Successful main pushes serialize releases to the personal Cloudflare account using CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in GitHub Actions. For a manual release authenticate Wrangler to the same account with Workers Scripts and D1 edit permissions. Review migration SQL first.

```sh
vp run ready
vp run migrate:prod
vp run deploy
```

For first-time setup or an intentional rollback, run `vp run import:prod spring-2027` after migrations with the reviewed files in place. Routine deployments must skip this step.

Only apps/web/dist is served as static assets. Check /api/terms and open a new share URL directly after deployment. The daily Worker trigger removes expired snapshots. The API checks expiry on every read.
