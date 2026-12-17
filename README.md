[![sabaq, a course planner for Nazarbayev University](apps/web/public/og.png)](https://sabaq.ieraasyl.workers.dev)

**[Open sabaq](https://sabaq.ieraasyl.workers.dev)** | [Run locally](#run-locally) | [Catalog guide](data/README.md)

Build a weekly timetable for your undergraduate courses at Nazarbayev University. Choose sections or generate schedules around your preferred times. Spot overlaps and save alternative plans in your browser.

Check your registration priorities and see when the registrar changes a course in your plan. Your academic details stay in your browser. Confirm registration access, linked sections and seats with NU.

Share a read-only copy with a friend. The link keeps your section choices fixed for 90 days and shows the latest catalog details. Your plan name stays on your device.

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

## Share verification

Only creating links uses [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/).
Loopback hosts use [Cloudflare test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/).
Local sharing and the Worker integration test need internet access to Cloudflare. Unit and browser tests simulate verification.

Before merging the first release, create a **Managed** Turnstile widget for
`sabaq.ieraasyl.workers.dev` with pre-clearance off. In Workers & Pages, open the **sabaq**
Worker, then Settings > Variables and Secrets. Add both values as **Secret** and deploy the
settings before merging. The Worker publishes `TURNSTILE_SITE_KEY` to browsers. Put only the
public sitekey there. Store the matching private key in `TURNSTILE_SECRET_KEY`.
Wrangler requires both bindings during deployment. GitHub Actions needs no Turnstile values.

## License

The source code is available under the [MIT License](LICENSE). The registrar reports in `data/` are excluded from this license.
