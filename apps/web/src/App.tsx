import { useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { hc } from "hono/client";
import type { AppType } from "@sabaq/api";
import { choose, hue, search, slots, snapshot } from "@sabaq/shared";
import type { Plan, Problem, Section, Course } from "@sabaq/shared";
import {
  CalendarDays,
  Search,
  Share2,
  Plus,
  X,
  ChevronDown,
  Copy,
  Pencil,
  Trash2,
} from "lucide-react";
import { Button } from "./components/ui/button";
import { calendar, clock, dayName, download, eligible } from "./export";
import { Week } from "./Week";
const api = hc<AppType>("/").api;
type Named = Plan & { name: string };
type Library = { plans: Array<Named>; active: number };
const blank = (term = "spring-2027", name = "My schedule"): Named => ({ term, name, courses: [] });
const initial = { plans: [blank()], active: 0 };
function restore() {
  try {
    const raw = localStorage.getItem("sabaq");
    if (!raw) {
      return initial;
    }
    const data = JSON.parse(raw) as Library;
    if (
      !data.plans[data.active] ||
      !data.plans.every(
        ({ term, courses, name }) =>
          typeof name === "string" && snapshot.safeParse({ term, courses }).success,
      )
    ) {
      throw Error();
    }
    return data;
  } catch {
    return null;
  }
}
function failure(error: Problem) {
  return new Error(
    error.code === "expired" ? "This shared plan expired after 90 days." : error.message,
  );
}
function Rules({ term, id }: { term: string; id: string }) {
  const rules = useQuery({
    queryKey: ["rules", term, id],
    queryFn: async () => {
      const r = await api.rules[":term"][":id"].$get({ param: { term, id } });
      if (!r.ok) {
        throw Error("Unable to load rules");
      }
      return r.json();
    },
  });
  if (!rules.data) {
    return (
      <p>
        {rules.isError ? "Rules unavailable. See the NU requirements PDF." : "Loading rules..."}
      </p>
    );
  }
  if (rules.data.length !== 1) {
    return (
      <p>
        Unresolved reference. See the NU requirements PDF for {term}, {id}{" "}
        {rules.data.map((r) => r.page).join(", ")}
      </p>
    );
  }
  const r = rules.data[0];
  return (
    <div className="rules">
      {r.context}, PDF p. {r.page}
      {r.endPage && " to " + r.endPage}
      {r.fields.map((v, i) => (
        <p key={i}>
          <b>
            {
              [
                "Prerequisites",
                "Corequisites",
                "Antirequisites",
                "Priority 1",
                "Priority 2",
                "Priority 3",
                "Priority 4",
              ][i]
            }
          </b>
          <br />
          {v || "Blank in source"}
        </p>
      ))}
    </div>
  );
}
export default function App({ shared }: { shared?: string }) {
  const [library, setLibrary] = useState(restore);
  const { plans, active } = library ?? initial;
  const [notice, tell] = useState(""),
    [q, query] = useState(""),
    [expanded, expand] = useState(""),
    [preview, show] = useState("");
  const paper = useRef<HTMLDivElement>(null);
  const link = useQuery({
    queryKey: ["share", shared],
    enabled: !!shared,
    retry: false,
    queryFn: async () => {
      const r = await api.plans[":id"].$get({ param: { id: shared! } });
      if (!r.ok) {
        throw failure(await r.json());
      }
      return r.json();
    },
  });
  const plan = shared ? { ...(link.data ?? blank()), name: "Shared schedule" } : plans[active];
  const { term, courses, name } = plan;
  const terms = useQuery({
    queryKey: ["terms"],
    queryFn: async () => {
      const r = await api.terms.$get();
      if (!r.ok) {
        throw Error();
      }
      return r.json();
    },
  });
  const catalog = useQuery({
    queryKey: ["catalog", term],
    queryFn: async () => {
      const r = await api.catalog[":term"].$get({ param: { term } });
      if (!r.ok) {
        throw Error();
      }
      return r.json();
    },
  });
  const all = catalog.data ?? [];
  const selected = slots(plan, all);
  const stamp = terms.data?.find((t) => t.term === term)?.stamp.slice(0, 10) ?? "unknown";
  function save(next: Library) {
    if (!library) {
      return false;
    }
    try {
      localStorage.setItem("sabaq", JSON.stringify(next));
      setLibrary(next);
      tell("");
      show("");
      return true;
    } catch {
      tell("Browser storage unavailable. Changes could not be saved.");
      return false;
    }
  }
  function edit(changes: Partial<Named>) {
    if (!shared) {
      save({ plans: plans.map((p, i) => (i === active ? { ...p, ...changes } : p)), active });
    }
  }
  function add(p: Named) {
    const label = prompt("Plan name", p.name)?.trim();
    if (
      label &&
      save({ plans: [...plans, { ...p, name: label }], active: plans.length }) &&
      shared
    ) {
      location.assign("/");
    }
  }
  async function share() {
    try {
      const r = await api.plans.$post({ json: { term, courses } });
      if (!r.ok) {
        throw failure(await r.json());
      }
      const { url } = await r.json();
      const href = new URL(new URL(url).pathname, location.origin).href;
      tell(href);
      await navigator.clipboard?.writeText(href).catch(() => {});
    } catch (error) {
      tell(error instanceof Error ? error.message : "Sharing failed");
    }
  }
  async function png() {
    try {
      const { toPng } = await import("html-to-image");
      download(
        await toPng(paper.current!, { pixelRatio: 2, backgroundColor: "white" }),
        name + ".png",
      );
    } catch {
      tell("PNG export failed. Please retry.");
    }
  }
  const omitted = selected.filter((m) => !eligible(m));
  function ics() {
    if (
      omitted.length &&
      !confirm(
        "Missing dates or times. These meetings will be omitted: " +
          omitted.map((m) => m.label).join(", "),
      )
    ) {
      return;
    }
    download(
      "data:text/calendar;charset=utf-8," + encodeURIComponent(calendar(term, selected)),
      name + ".ics",
    );
  }
  function section(c: Course, s: Section, ids: Array<string>) {
    const key = c.id + "/" + s.id;
    return (
      <button
        type="button"
        key={key}
        id={key}
        className="section"
        disabled={!!shared}
        aria-pressed={ids.includes(s.id)}
        onMouseEnter={() => show(key)}
        onMouseLeave={() => show("")}
        onFocus={() => show(key)}
        onBlur={() => show("")}
        onClick={() => edit(choose(plan, c, s))}
      >
        <strong>
          {s.id} {ids.includes(s.id) && "✓ Selected"}
        </strong>
        {s.meetings.map((m, i) => (
          <div key={i}>
            {m.online
              ? "Online/Distant, no scheduled time"
              : dayName(m) +
                " " +
                (m.a === null || m.b === null ? "Unknown time" : clock(m.a) + " to " + clock(m.b))}
            <br />
            {m.faculty || "Instructor unknown"}
            <br />
            {m.room || "Room unknown"}
            <br />
            {m.start || "?"} to {m.end || "?"}
            <br />
            <small>
              {m.enrolled ?? "?"} enrolled / {m.capacity ?? "?"} section seats as of {stamp}
            </small>
          </div>
        ))}
      </button>
    );
  }
  if (shared && !link.data) {
    return (
      <main>
        {link.error?.message || "Opening shared schedule..."} <a href="/">My plans</a>
      </main>
    );
  }
  const results = all.filter((c) => search(c, q));
  const chosen = all.filter((c) => courses.some((x) => x.id === c.id));
  const pending = courses.filter((x) => !x.sections.length).length;
  return (
    <main
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          show("");
          query("");
        }
      }}
    >
      <header>
        <h1>
          <CalendarDays />
          sabaq
        </h1>
        {shared ? (
          <>
            <b>Shared preview</b>
            <Button onClick={() => add(plan)}>Save a copy</Button>
            <a href="/">My plans</a>
          </>
        ) : (
          <>
            <select aria-label="Term" value={term} onChange={(e) => add(blank(e.target.value))}>
              {(terms.data ?? [{ term }]).map((t) => (
                <option key={t.term} value={t.term}>
                  {t.term.replace("-", " ")}
                </option>
              ))}
            </select>
            <select
              aria-label="Plan"
              value={active}
              onChange={(e) => save({ plans, active: Number(e.target.value) })}
            >
              {plans.map((p, i) => (
                <option key={i} value={i}>
                  {p.name}
                </option>
              ))}
            </select>
            <Button variant="ghost" title="New plan" onClick={() => add(blank(term, "New plan"))}>
              <Plus />
            </Button>
            <Button
              variant="ghost"
              title="Rename"
              onClick={() => {
                const label = prompt("Plan name", name)?.trim();
                if (label) {
                  edit({ name: label });
                }
              }}
            >
              <Pencil />
            </Button>
            <Button
              variant="ghost"
              title="Duplicate"
              onClick={() => add({ ...plan, name: name + " copy" })}
            >
              <Copy />
            </Button>
            <Button
              variant="ghost"
              title="Delete"
              onClick={() => {
                if (confirm("Delete " + name + "?")) {
                  save(
                    plans.length === 1
                      ? initial
                      : { plans: plans.filter((_, i) => i !== active), active: 0 },
                  );
                }
              }}
            >
              <Trash2 />
            </Button>
          </>
        )}
        <span className="grow" />
        <Button variant="outline" onClick={png}>
          PNG
        </Button>
        <Button variant="outline" onClick={ics}>
          ICS
        </Button>
        {!shared && (
          <Button onClick={share}>
            <Share2 /> Share
          </Button>
        )}
      </header>
      {!library && (
        <p role="alert">Cannot read browser storage. Saving disabled to protect existing plans.</p>
      )}
      {notice && (
        <div role="status">
          {notice.startsWith("http") ? (
            <>
              <a href={notice}>{notice}</a> Anyone with this link can view this snapshot for 90
              days.
            </>
          ) : (
            notice
          )}{" "}
          <button type="button" onClick={() => tell("")}>
            Dismiss
          </button>
        </div>
      )}
      <div className="workspace">
        <aside>
          {!shared && (
            <label>
              <Search size={17} />
              <input
                type="search"
                placeholder="Course, code or instructor"
                value={q}
                onChange={(e) => query(e.target.value)}
              />
            </label>
          )}
          {catalog.isPending ? (
            "Loading courses..."
          ) : catalog.isError || !all.length ? (
            <p>
              Catalog unavailable.{" "}
              <button type="button" onClick={() => void catalog.refetch()}>
                Retry
              </button>
            </p>
          ) : null}
          {q.trim() && (
            <div className="results">
              {!results.length && "No courses found"}
              {results.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  disabled={courses.some((x) => x.id === c.id)}
                  onClick={() => {
                    edit({ courses: [...courses, { id: c.id, sections: [] }] });
                    query("");
                    expand(c.id);
                  }}
                >
                  <b>{c.code}</b> / {c.credits} ECTS
                  <br />
                  {c.title}
                </button>
              ))}
            </div>
          )}
          <h2>
            Courses <small>{chosen.reduce((sum, c) => sum + c.credits, 0)} ECTS</small>
          </h2>
          {pending > 0 && <p>{pending} awaiting section choices</p>}
          {!courses.length && (
            <div className="empty">
              <CalendarDays size={32} />
              <b>No courses yet</b>
              <p>{shared ? "This plan is empty." : "Search above to add your first course."}</p>
            </div>
          )}
          {courses.map((item) => {
            const c = chosen.find((x) => x.id === item.id);
            const ids = item.sections;
            return (
              <article
                key={item.id}
                style={{ borderLeftColor: "hsl(" + hue(item.id) + " 55% 45%)" }}
              >
                <div className="row">
                  <button
                    type="button"
                    aria-expanded={expanded === item.id}
                    onClick={() => expand(expanded === item.id ? "" : item.id)}
                  >
                    <b>{c?.code ?? item.id}</b> <ChevronDown size={15} />
                  </button>
                  {!shared && (
                    <button
                      type="button"
                      title="Remove course"
                      onClick={() => edit({ courses: courses.filter((x) => x.id !== item.id) })}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
                {c ? (
                  <>
                    {c.title}
                    <p>
                      {c.credits} ECTS / {c.us} US credits
                    </p>
                  </>
                ) : (
                  "Unavailable course"
                )}
                <b>{ids.join(", ") || "Choose sections"}</b>
                {ids
                  .filter((id) => !c?.sections.some((s) => s.id === id))
                  .map((id) => (
                    <p key={id}>Unresolved: {id}</p>
                  ))}
                {expanded === item.id && c && (
                  <>
                    <details>
                      <summary>Registration rules</summary>
                      <Rules term={term} id={item.id} />
                    </details>
                    {[...new Set(c.sections.map((s) => s.component))].map((group) => (
                      <div key={group}>
                        <h3>{group}</h3>
                        {c.sections
                          .filter((s) => s.component === group)
                          .map((s) => section(c, s, ids))}
                      </div>
                    ))}
                  </>
                )}
              </article>
            );
          })}
        </aside>
        <div className="canvas">
          <Week
            title="Weekly schedule"
            items={slots(plan, all, preview)}
            open={(m) => {
              expand(m.course);
              requestAnimationFrame(() => {
                const el = document.getElementById(m.course + "/" + m.section);
                el?.scrollIntoView({ block: "center" });
                el?.focus();
              });
            }}
          />
        </div>
      </div>
      <div inert className="offscreen">
        <div ref={paper}>
          <Week print items={selected} title={"sabaq / " + name + " / " + term} />
        </div>
      </div>
    </main>
  );
}
