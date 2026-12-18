# Registrar catalog

The [importer](../apps/catalog/src/catalog/importer.py) verifies the three source files against their manifest before loading undergraduate courses into D1. Run commands from the repository root after [local setup](../README.md#run-locally).

## Add a term

1. Download the full XLS and PDF from [Course schedules](https://registrar.nu.edu.kz/course-schedules) and the UG PDF from [Course requirements](https://registrar.nu.edu.kz/course-requirements). Check that all three links use the same `termid` and the requirements link uses `academiclevel=1`.
2. Save them as `schedule.xls`, `schedule.pdf` and `requirements.pdf` in `data/TERM`. Use a lowercase slug such as `spring-2027`. Follow the [Spring manifest](spring-2027/manifest.json) for original filenames, SHA-256 hashes and timestamps with UTC offsets. Prefer printed timestamps and use `null` when unknown.
3. Update the [schedule](../packages/shared/schedule.ts), including breaks and holidays from the registrar academic calendar, [planner default](../apps/web/src/lib/storage.ts), [catalog tests](../apps/catalog/tests) and [CI checks](../.github/workflows/release.yml). Substitute the new slug and registrar ID in the commands below.
4. Run `vp run verify spring-2027`, then `vp run import spring-2027` and the local checks. The scheduled sync needs a verified baseline in production D1. For an authorized first import, apply [production migrations](../AGENTS.md#deployments) before running `vp run import:prod spring-2027`. Then run `vp run catalog:deploy` and verify both versions as described below.

## Verify changes

- Run `vp run ready` for checks and builds or `vp run check:python` for Ruff, ty and offline pytest tests.
- With `vp run dev` running, run `vp run test:catalog` in another terminal. It imports the local catalog twice and creates a local share.
- Run `vp run check:priorities` to test every supported profile against the checked-in term. Review unfamiliar groups in the requirements PDF before updating the [matcher](../packages/shared/priorities.ts) and its [tests](../packages/shared/priorities.test.ts). Keep uncertain matches marked **Needs review**.
- Run `uv run --project apps/catalog --locked python -m catalog.diagnostics spring-2027` to inspect component patterns, duplicate times, untimed sections and overlaps. Review courses with no conflict-free combination or unusually many choices. Section numbers and seat totals alone cannot establish which components must be taken together.

Run `vp run sync:local` to download fresh reports and update local D1. If it fails, inspect the files under the printed temporary directory.

Run `vp run sync spring-2027 --term-id 826` to compare fresh registrar reports with the checked-in snapshot without writing to D1.

The Spring 2027 workbook reports corruption, so the importer opens it in tolerant mode. It expands combined weekdays, carries section details onto PDF continuation rows and compares complete meetings including duplicate counts. Each scheduled course must match one requirements record. Course IDs use the first normalized alias. Section IDs use the full section code.

The checked-in snapshot has 430 offerings and 1,607 meetings, including 52 online meetings and 13 meetings from continuation rows. Five courses appear only in the requirements PDF. They are BIOL 392 (page 3), BIOL 470 and BIOL 488 (page 4), WCS 362 (page 8) and CSCI 437 (page 32). The [NU advising FAQ](https://aao.nu.edu.kz/faq) treats blank priorities as open to all. Preserve all four columns, including gaps between tiers. `R` means Thursday. Room capacity and enrollment limits are separate.

## Public catalog

The [catalog Worker](../apps/api/wrangler.catalog.jsonc) serves only static assets. It has no database binding, secrets or scheduled triggers. The [exporter](../apps/catalog/src/catalog/assets.py) reads each active version from D1, checks the catalog digest and generates two public files per term.

- `/v1/TERM.json` contains the version, verification dates, latest change, enrollment and a SHA-256 object key. Browsers revalidate this file using the default ETag. Visible planners check every 270 to 300 seconds, and on stale focus or reconnect.
- `/objects/SHA256.json` contains courses, meetings and registration rules. Only existing object paths get a year of immutable caching. The planner verifies the exact bytes and schema before combining them with the matching enrollment map. The source reports, profiles, plans and personal notices never enter this upload.

Every successful sync publishes a fresh snapshot, including enrollment-only checks. Publication uses a clean temporary directory. The application and catalog have independent releases, so hourly checks cannot change application code. Existing API routes serve older clients, local development and cold starts if the static host fails. An open planner keeps its last valid data on refresh failure and shows a warning. A deployment can briefly expose different versions across locations. Do not roll back the app to undo a catalog change.

### Local verification

After migrating and importing a local catalog, run `vp run catalog:assets --dry-run` to verify the asset build and Wrangler configuration without publishing. To test the actual files, run `vp run catalog:assets` and then, from `apps/api`, run `vp exec wrangler dev --local --config wrangler.catalog.jsonc --port 8791 --inspector-port 9291`. In a second terminal at the root:

- `vp run bench:catalog` checks the local manifest, hash and schema and runs 3,000 arrivals over 60 seconds, 1,000 over 10 seconds, then 1,000 over four seconds. Each arrival waits for the status and downloads the complete object. The fixed loopback target rejects redirects. The numbers include the local client, server and response transfer. They do not predict production latency.
- `VITE_CATALOG_ORIGIN=http://127.0.0.1:8791 vp run dev` uses local static assets with the usual local API. Leave this variable unset for normal development and CI. The production hostname selects the public asset host automatically.

### First deployment and monitoring

1. Confirm the Cloudflare account has a free Worker slot for `sabaq-catalog`, the expected workers.dev subdomain and unused rate-limit namespace `1002`. The existing token needs Workers Scripts edit and D1 access. Check available account quotas before the rush. Apply migrations during a quiet period. Index creation charges writes for existing shares.
2. With a verified active term in production D1, run `vp run catalog:deploy` **before** releasing the static-first frontend. This command reads production D1 and uploads to the catalog Worker. It ignores local build output. Pause concurrent registrar publications during manual operations.
3. Compare `version`, `checked` and `changed` at [catalog status](https://sabaq-catalog.ieraasyl.workers.dev/v1/spring-2027.json) and [API terms](https://sabaq.ieraasyl.workers.dev/api/terms). Verify that the object referenced by `asset` returns JSON, matches the SHA-256 key and permits cross-origin reads. Then release the app and check a new share directly.
4. The catalog workflow retries asset publication three times in total. If it fails after D1 activation, the previous public snapshot remains visible and the API may be ahead. Rerun `vp run catalog:deploy` from the active D1 state, or let the next successful sync repair it. Check both endpoints again.

Monitor Worker requests and CPU errors, D1 reads, writes, storage, and share rejections. Share creation allows 15 requests per browser per minute with a 150 per minute network backstop. Clients without a valid browser ID use the IP limit of 15. The database transaction caps new links at 6,000 or 3,000,000 payload bytes each UTC day, whichever comes first. This reserves room for publication and cleanup. At the byte cap, 90 days of payloads occupy up to 270 MB before indexes, fragmentation and history. These caps do not guarantee room on an already full database. The counter stores only daily totals. Existing share reads still check expiry independently.

## Automatic checks

The [Worker](../apps/api/wrangler.jsonc) checks the [registrar schedule](../packages/shared/schedule.ts) at minute 37 each hour and dispatches the [catalog workflow](../.github/workflows/catalog.yml) on main only when due. Manual runs bypass the schedule.

Before deploying, create a fine-grained GitHub token limited to `ieraasyl/sabaq` with Actions read and write access. From `apps/api`, run `vpx wrangler secret put CATALOG_DISPATCH_TOKEN` and enter it at the prompt. Rotate it before expiry using the same command. Local development and tests need no live token.

Check Cloudflare cron events for dispatch failures and GitHub Actions for sync results. A successful dispatch only means GitHub accepted the request. A lost response can cause a second run on retry. Workflow concurrency serializes runs.

Times are in Almaty time (UTC+5).

| Spring 2027 period                          | Registrar checks              |
| ------------------------------------------- | ----------------------------- |
| Before December 15, 2026                    | 00:37, 06:37, 12:37 and 18:37 |
| December 15 through December 24 inclusive   | Hourly at minute 37           |
| December 25 until January 22, 2027 at 17:30 | 00:37, 06:37, 12:37 and 18:37 |
| After registration closes                   | Daily at 06:37                |

- Downloads run sequentially with ten seconds between requests. Transient failures retry after 30 and 60 seconds. Longer `Retry-After` instructions take precedence. Delays over three minutes stop the run.
- The [sync job](../apps/catalog/src/catalog/sync.py) compares normalized records with active D1, ignoring generation times and record order. The schedule must be at most an hour old, allowing five minutes of forward clock skew.
- Every sync stores current enrollment by section in `terms`, apart from the catalog version, and the API adds it to each section. Otherwise unchanged data advances only the checked time. The sidebar shows when the last recorded change was synced. It refreshes every five minutes while visible and warns after three missed checks with 15 minutes of grace. Manual imports clear the checked time, so the API falls back to the source time.
- Publication checks row counts, JSON and the active version before switching catalogs. D1 keeps the active version and up to two distinct previous versions per term. Imports preserve shared plans.

## Change history

Each publication records one row per changed course in the D1 `changes` table, with the course and its changed sections before and after. Manual imports and rollbacks are recorded too. The first import of a term and a repeated publication add nothing. Rows are never pruned.

Added or removed courses and sections count as changes, as do titles, credits, meeting days, times and dates, rooms, instructors, section capacity, requirements and priorities. Room capacity, PDF page numbers and requirements headings do not. A catalog that differs only in these becomes a new version without a history entry. Enrollment and record order never create a version.

The [importer](../apps/catalog/src/catalog/importer.py) decides what to record. The [shared module](../packages/shared/changes.ts) validates the rows and labels what changed. Keep the two aligned. The [backfill migration](../apps/api/drizzle/0004_backfill_changes.sql) holds the two updates published on December 15, 2026, before history was kept.

## Publication and recovery

The registrar is authoritative, so every snapshot that passes verification is published, whatever the size of the change. All three reports must download and parse, the XLS and PDF schedules must match, and each scheduled course must match one requirements record. If a check fails, the active catalog stays in place until the next sync.

Run **Sync registrar catalog** on `main` for an extra check. The CLI and run summaries count changes shown in the catalog history. The raw comparison in `changes.json` also includes differences such as page numbers and instructor name formatting. For details, inspect `changes.json`, `previous.json`, `catalog.json` and the source reports with their manifest in the run's artifact. Actions retains changed snapshots for 30 days.

For an authorized rollback, pause the workflow and restore the earlier `data/TERM` directory from Git or a verified artifact. Run `vp run verify spring-2027`, `vp run import:prod spring-2027` and `vp run catalog:deploy`. Verify the public status, object and API terms as described above. Keep the workflow paused until the registrar corrects its reports, because the next sync publishes its current version again.
