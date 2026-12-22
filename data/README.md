# Registrar catalog

The [importer](../apps/catalog/src/catalog/importer.py) verifies the three source files against their manifest before loading undergraduate courses into D1. Run commands from the repository root after [local setup](../README.md#run-locally).

## Add a term

1. Download the full XLS and PDF from [Course schedules](https://registrar.nu.edu.kz/course-schedules) and the UG PDF from [Course requirements](https://registrar.nu.edu.kz/course-requirements). Check that all three links use the same `termid` and the requirements link uses `academiclevel=1`.
2. Save them as `schedule.xls`, `schedule.pdf` and `requirements.pdf` in `data/TERM`. Use a lowercase slug such as `spring-2027`. Follow the [Spring manifest](spring-2027/manifest.json) for original filenames, SHA-256 hashes and timestamps with UTC offsets. Prefer printed timestamps and use `null` when unknown.
3. Update the [schedule](../packages/shared/schedule.ts), including breaks and holidays from the registrar academic calendar, [planner default](../apps/web/src/lib/storage.ts), [catalog tests](../apps/catalog/tests) and [CI checks](../.github/workflows/release.yml). Substitute the new slug and registrar ID in the commands below.
4. Run `vp run verify spring-2027`, then `vp run import spring-2027` and the local checks. The scheduled sync needs a verified baseline in production D1. For an authorized first import, apply [production migrations](../AGENTS.md#deployments), run `vp run import:prod spring-2027` and `vp run catalog:deploy`, then [check both endpoints](#publication-and-recovery).
5. Update `ACTIVE`, `ACTIVE_ID` and the newest-first list of prior undergraduate terms in [history.py](../apps/catalog/src/catalog/history.py). Run `vp run catalog:history` and review the [course index](prerequisite-history.json) and [semester schedules](history/).

## Course history

The index includes published rules for courses with no sections in the active semester’s checked-in schedule. Students can find these courses in catalog search and follow links to them from registration rules. Planner search and schedule generation only use scheduled courses. Instructor search uses current sections only.

Run `vp run catalog:history` again when updating the checked-in reports. Unscheduled listings stay fixed between builds. If a course gains sections, its live rules take precedence.

The course catalog uses [undergraduate requirements](https://registrar.nu.edu.kz/course-requirements) and [schedule workbooks](https://registrar.nu.edu.kz/course-schedules) separately. A scheduled appearance requires an undergraduate section in the workbook. It does not establish that the class ran. The semester selector in the Sections tab changes sections, credits and enrollment links. For past courses, the Registration rules label shows the term of the latest unambiguous listing. That term can be newer than the last scheduled section. Empty or conflicting listings suppress older rules. The active baseline and live catalog take precedence over historical rules.

Run `vp run catalog:history` when adding a term. It downloads the previous terms' requirements PDFs and schedule workbooks into temporary storage, validates term headings and matches undergraduate sections to requirements before writing the snapshot. To use cached reports, run `vp run catalog:history --reports PATH` with `requirements.pdf` and `schedule.xls` in each `PATH/TERM_ID/`. Keep raw historical reports outside the repository. Only the current catalog syncs automatically. The catalog loads the history index on entry. The planner loads it when a student opens course details. Both load each archived [schedule](history/) on demand. The workbooks use the same section parser as the current catalog. A cross-listed course can have additional sections under one alias, so the generator combines them when titles and credits agree and section IDs are distinct. Historical courses never enter D1, planner search or schedule generation.

## Verify changes

- Run `vp run ready` for checks and builds or `vp run check:python` for Ruff, ty and offline pytest tests.
- With `vp run dev` running, run `vp run test:catalog` in another terminal. It imports the local catalog twice and creates a local share.
- Run `vp run check:priorities` to test every supported profile against the checked-in term. Review unfamiliar groups in the requirements PDF before updating the [matcher](../packages/shared/priorities.ts) and its tests. Keep uncertain matches marked **Needs review**.
- Run `uv run --project apps/catalog --locked python -m catalog.diagnostics spring-2027` to inspect component patterns, duplicate times, untimed sections and overlaps. Section numbers and seat totals alone cannot establish which components must be taken together.
- Run `vp run sync:local` to download fresh reports into local D1, or `vp run sync spring-2027 --term-id 826` to compare them with the checked-in snapshot without writing.

The registrar's reports have quirks the importer handles: the workbook opens only in tolerant mode, PDF continuation rows carry section details forward, and some courses appear only in the requirements PDF. Each scheduled course must match one requirements record. Blank priorities are open to all, per the [NU advising FAQ](https://aao.nu.edu.kz/faq). Preserve all four priority columns, including gaps between tiers. `R` means Thursday.

## Public catalog

The [catalog Worker](../apps/api/wrangler.catalog.jsonc) serves only static assets that the [exporter](../apps/catalog/src/catalog/assets.py) generates from active D1 versions: `/v1/TERM.json` with the version, dates and SHA-256 key, and the immutable `/objects/SHA256.json` it points to. Source reports, profiles, plans and notices never enter the upload. The planner falls back to the API routes if the static host fails.

The app and catalog release independently. Do not roll back the app to undo a catalog change.

To test locally, run `vp run catalog:assets --dry-run`, or `vp run catalog:assets` and then, from `apps/api`, `vp exec wrangler dev --local --config wrangler.catalog.jsonc --port 8791 --inspector-port 9291`. With that running, `vp run bench:catalog` load-tests it and `VITE_CATALOG_ORIGIN=http://127.0.0.1:8791 vp run dev` points the planner at it. Leave the variable unset otherwise.

## Automatic checks

The [Worker](../apps/api/wrangler.jsonc) runs hourly and dispatches the [catalog workflow](../.github/workflows/catalog.yml) when the [registrar schedule](../packages/shared/schedule.ts) says a check is due. Manual runs bypass the schedule. Enrollment can change between exports, so the sync reads it from the XLS and ignores it when comparing meetings with the PDF. Every sync records enrollment, and every successful one publishes a fresh snapshot.

Dispatch uses the `CATALOG_DISPATCH_TOKEN` Worker secret: a fine-grained GitHub token limited to `ieraasyl/sabaq` with Actions read and write access. Set or rotate it from `apps/api` with `vpx wrangler secret put CATALOG_DISPATCH_TOKEN`. Local development needs no token.

Check Cloudflare cron events for dispatch failures and GitHub Actions for sync results. Also watch Worker errors, D1 usage and share rejections against the limits in [the API](../apps/api/index.ts) and [Wrangler config](../apps/api/wrangler.jsonc).

## Change history

Each publication records one row per changed course in the D1 `changes` table, including manual imports and rollbacks. Rows are never pruned. Added or removed courses and sections count, as do titles, credits, meeting times, rooms, instructors, section capacity, requirements and priorities. Room capacity, PDF page numbers, enrollment and record order do not. The [importer](../apps/catalog/src/catalog/importer.py) and [shared module](../packages/shared/changes.ts) must agree on these rules.

## Publication and recovery

Every snapshot that passes verification is published, whatever the size of the change. If a check fails, the active catalog stays in place until the next sync.

After a publication or deploy, compare `version`, `checked` and `changed` at [catalog status](https://sabaq-catalog.ieraasyl.workers.dev/v1/spring-2027.json) and [API terms](https://sabaq.ieraasyl.workers.dev/api/terms), and check that the referenced object returns JSON matching its key. If asset publication fails after D1 activation, the previous snapshot stays public. Rerun `vp run catalog:deploy` or wait for the next sync.

Actions keeps a snapshot for 30 days when the catalog changes or any attempt finds an XLS/PDF mismatch, even if a retry succeeds without changes. Changed snapshots include `changes.json`, `previous.json` and `catalog.json`. Only the last download's source reports are retained.

The first two attempts save disagreements in `attempt-1/mismatches.json` and `attempt-2/mismatches.json` respectively. A third mismatch writes `mismatches.json` at the snapshot root. Each report groups unmatched rows by course, section and weekday and lists `differentFields` when exactly one row remains on each side.

For an authorized rollback, pause the workflow and restore the earlier `data/TERM` directory from Git or a verified artifact. Run `vp run verify spring-2027`, `vp run import:prod spring-2027` and `vp run catalog:deploy`, then check both endpoints. Keep the workflow paused until the registrar corrects its reports, because the next sync republishes them.
