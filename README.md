# sabaq

Weekly timetable planner for Nazarbayev University undergraduates.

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
