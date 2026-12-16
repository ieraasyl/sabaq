[![sabaq, a course planner for Nazarbayev University](apps/web/public/og.png)](https://sabaq.ieraasyl.workers.dev)

**[Open sabaq](https://sabaq.ieraasyl.workers.dev)** | [Run locally](#run-locally) | [Catalog guide](data/README.md)

Build a weekly timetable for your undergraduate courses at Nazarbayev University. Choose sections, spot overlapping classes, and save alternative plans in your browser.

Share a read-only copy with a friend. The link keeps your section choices fixed for 90 days and shows the latest catalog details. Your plan name stays on your device.

## Try other sections

Drag a class onto a highlighted time to switch all its meetings together. If several sections meet at that time, choose one from the list. You can also use **Change section** on the class with a tap or keyboard. Undo restores your previous choice.

Add the courses you want, then choose **Generate schedules**. Lock sections you want to keep and adjust your time preferences. Compare results on the weekly calendar and save a favorite as a new plan. Generation runs in your browser. If a move creates a conflict, **Find alternatives** keeps the moved section fixed and looks for schedules with fewer changes.

The generator assumes one section per included component. Check linked sections, requirements and seats with the registrar. Untimed classes cannot be checked for overlaps. Large searches may stop early, so the best result shown may be one of several possibilities.

## Follow registrar changes

When the registrar moves, changes or removes a class in your plan, a notice above the calendar shows what it was and what it is now, including new overlaps. Your browser compares the catalog with the details it last showed you, so your plans stay on your device. Tracking starts the first time you open sabaq with that class selected.

Choose **See changes** in the sidebar for the history of catalog updates. Switch to **My courses** to see only the courses in your saved plans.

## Run locally

Install [Vite+](https://viteplus.dev/guide/) and [uv](https://docs.astral.sh/uv/getting-started/installation/), then run from the repository root. uv installs Python 3.15.3 for the catalog.

```sh
vp install
uv sync --project apps/catalog --locked
vp run migrate
vp run import spring-2027
vp run dev
```

Open [localhost:5173](http://localhost:5173) and add a course to your timetable. Plans autosave in your browser. The local Worker serves the included Spring 2027 catalog from D1.

See [AGENTS.md](AGENTS.md) for development and deployment, and [the catalog guide](data/README.md) for registrar updates and recovery.

## Check schedule planning

Run `vp run ready` for the standard checks. For the Chromium test, run `vp exec playwright install chromium --only-shell` from `apps/web` once, then `vp run test:browser` from the repository root. The test uses the production build with a local fixture and exercises the real worker.

Run `vp run bench:schedules` to time the solver against the checked-in Spring 2027 reports. The benchmark excludes catalog extraction time and does not access D1.

## License

The source code is available under the [MIT License](LICENSE). The registrar reports in `data/` are excluded from this license.
