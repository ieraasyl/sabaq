# sabaq

Weekly timetable planner for Nazarbayev University undergraduates.

## Run locally

Install [Vite+](https://viteplus.dev/guide/) and Python 3.12 or 3.13, then run from the repository root.

```sh
vp install
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
vp run migrate
vp run import spring-2027
vp run dev
```

Open [localhost:5173](http://localhost:5173) and add a course to your timetable. Plans autosave in your browser. The local Worker serves the included Spring 2027 catalog from D1.

See [AGENTS.md](AGENTS.md) for development and deployment, and [the catalog guide](data/README.md) for registrar updates and recovery.
