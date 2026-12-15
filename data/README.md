# Registrar catalog

The [importer](../apps/catalog/src/catalog/importer.py) verifies the three source files against their manifest before loading undergraduate courses into D1. Run commands from the repository root after [local setup](../README.md#run-locally).

## Add a term

1. Download the full XLS and PDF from [Course schedules](https://registrar.nu.edu.kz/course-schedules) and the UG PDF from [Course requirements](https://registrar.nu.edu.kz/course-requirements). Check that all three links use the same `termid` and the requirements link uses `academiclevel=1`.
2. Save them as `schedule.xls`, `schedule.pdf` and `requirements.pdf` in `data/TERM`. Use a lowercase slug such as `spring-2027`. Follow the [Spring manifest](spring-2027/manifest.json) for original filenames, SHA-256 hashes and timestamps with UTC offsets. Prefer printed timestamps and use `null` when unknown.
3. Update the [schedule](../packages/shared/schedule.ts), including breaks and holidays from the registrar academic calendar, [planner default](../apps/web/src/lib/storage.ts), [catalog tests](../apps/catalog/tests) and [CI checks](../.github/workflows/release.yml). Substitute the new slug and registrar ID in the commands below.
4. Run `vp run verify spring-2027`, then `vp run import spring-2027` and the local checks. The scheduled sync needs a reviewed baseline in production D1. For an authorized first import, apply [production migrations](../AGENTS.md#deployments) before running `vp run import:prod spring-2027`.

## Verify changes

Run `vp run ready` for all checks and builds, or `vp run check:python` for Ruff, ty and the offline pytest suite. With `vp run dev` running, use a second terminal for the catalog integration test. The integration test imports the catalog twice and creates a local share.

```sh
vp run test:catalog
```

Run `vp run sync:local` to download fresh reports and update local D1. If a change requires review, inspect `snapshot/changes.json`, `snapshot/previous.json` and `snapshot/catalog.json` under the printed temporary directory. To accept the reviewed change within the one-hour publication window, use `vp run sync spring-2027 --release <directory>/snapshot --approval <review-key>`.

Run `vp run sync spring-2027 --term-id 826` to compare fresh registrar reports with the checked-in snapshot without writing to D1.

The Spring 2027 workbook reports corruption, so the importer opens it in tolerant mode. It expands combined weekdays, carries section details onto PDF continuation rows and compares complete meetings including duplicate counts. Each scheduled course must match one requirements record. Course IDs use the first normalized alias. Section IDs use the full section code.

The checked-in snapshot has 430 offerings and 1,607 meetings, including 52 online meetings and 13 meetings from continuation rows. Five courses appear only in the requirements PDF. They are BIOL 392 (page 3), BIOL 470 and BIOL 488 (page 4), WCS 362 (page 8) and CSCI 437 (page 32). Registration priorities are advisory. `R` means Thursday. Room capacity and enrollment limits are separate.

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
- Unchanged data advances only the checked time. Updated shows the active snapshot’s source time. The sidebar refreshes every five minutes while visible and warns after three missed checks with 15 minutes of grace. Manual imports clear the checked time, so the API falls back to the source time.
- Publication checks row counts, JSON and the active version before switching catalogs. D1 keeps the active version and up to two distinct previous versions per term. Imports preserve shared plans.

## Review and recovery

Run **Sync registrar catalog** on `main` with an empty approval input for an extra check. Any course removal, removal of more than 2% of sections, changes beyond enrollment to more than 10% of sections, or rule changes affecting more than 10% of courses require review.

1. Open the failed run summary and inspect `changes.json`, `previous.json`, `catalog.json` and the source reports with their manifest. Actions retains changed and held snapshots for 30 days.
2. To approve, rerun the workflow manually with the review key. It downloads fresh reports and accepts the key only if both versions still match. For a stale key, start another check without approval. Extraction failures always block publication.
3. For an authorized rollback, pause the workflow and restore the earlier `data/TERM` directory from Git or a verified artifact. Run `vp run verify spring-2027` and `vp run import:prod spring-2027`. Confirm the active catalog before resuming scheduled checks.
