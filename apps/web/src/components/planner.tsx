import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { Alert, AlertDescription, AlertAction } from "@/components/ui/alert";
import { useState, useRef, useMemo } from "react";
import { flushSync } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { choose, slots } from "@sabaq/shared";
import type { Plan } from "@sabaq/shared";
import { Crop, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { catalogQuery } from "@/lib/queries";
import { CalendarExport } from "./calendar-export";
import { exportPng } from "@/lib/export";
import { usePlans } from "@/hooks/use-plans";
import { CourseSidebar } from "./course-sidebar";
import { PlannerHeader } from "./planner-header";
import { CourseDetails } from "./course-details";
import { Sections } from "./section-toolbar";
import { PlanDialog } from "./plan-dialog";
import type { Action } from "./plan-dialog";
import { Week, gridBounds } from "./weekly-calendar";
export function Planner({ shared }: { shared?: Plan }) {
  const [action, ask] = useState<Action | null>(null);
  const [notice, tell] = useState(""),
    [expanded, expand] = useState(""),
    [preview, show] = useState("");
  const [crop, setCrop] = useState(() => {
    try {
      return localStorage.getItem("sabaq.crop") === "true";
    } catch {
      return false;
    }
  });
  function toggleCrop() {
    setCrop(!crop);
    try {
      localStorage.setItem("sabaq.crop", String(!crop));
    } catch {
      // Keep the view preference in memory when storage is unavailable.
    }
  }
  const [printing, setPrinting] = useState(false);
  const paper = useRef<HTMLDivElement>(null);

  const library = usePlans(
    shared,
    () => {
      tell("");
      show("");
    },
    tell,
  );
  const { plan, active, edit } = library;
  const { term, courses, name } = plan;
  const catalog = useQuery(catalogQuery(term));
  const all = catalog.data ?? [];
  const bounds = useMemo(
    () => gridBounds(catalog.data?.flatMap((c) => c.sections.flatMap((s) => s.meetings)) ?? []),
    [catalog.data],
  );
  const chosen = courses.map((item) => ({ item, c: all.find((c) => c.id === item.id) }));
  const selected = slots(plan, all);

  async function png() {
    if (printing) {
      return;
    }
    try {
      flushSync(() => setPrinting(true));
      await exportPng(paper.current!, name);
    } catch {
      tell("PNG export failed. Please retry.");
    } finally {
      setPrinting(false);
    }
  }
  const [exporting, setExporting] = useState(false);
  function focusSection(course: string, section: string) {
    expand(course);
    requestAnimationFrame(() => {
      const el = document.getElementById(course + "/" + section);
      el?.scrollIntoView({ block: "nearest", inline: "nearest" });
      el?.focus();
    });
  }
  const expandedCourse = chosen.find(({ item }) => item.id === expanded);
  const current = expandedCourse?.c;

  return (
    <SidebarProvider
      className="h-dvh min-h-0 overflow-hidden"
      style={{ "--sidebar-width": "19rem" } as React.CSSProperties}
    >
      <CourseSidebar
        term={term}
        catalog={all}
        chosen={chosen}
        current={expanded}
        readonly={!!shared}
        loading={catalog.isPending}
        retry={() => void catalog.refetch()}
        open={(id, section) => {
          if (id && !courses.some((x) => x.id === id)) {
            edit({ courses: [...courses, { id, sections: [] }] });
          }
          show("");
          if (section) {
            focusSection(id, section);
          } else {
            expand(id);
          }
        }}
        remove={(id) => edit({ courses: courses.filter((x) => x.id !== id) })}
      />
      <SidebarInset
        className="min-w-0"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            show("");
          }
        }}
      >
        {action && <PlanDialog action={action} close={() => ask(null)} />}

        {exporting && (
          <CalendarExport
            term={term}
            name={name}
            selected={selected}
            missing={chosen.flatMap(({ item, c }) =>
              item.sections
                .filter((id) => !c?.sections.some((s) => s.id === id && s.meetings.length))
                .map((id) => (c?.code ?? item.id) + " " + id),
            )}
            close={() => setExporting(false)}
          />
        )}
        <PlannerHeader
          library={library}
          shared={!!shared}
          ask={ask}
          tell={tell}
          png={png}
          ics={() => setExporting(true)}
        />
        {!library.available && (
          <Alert variant="destructive">
            <AlertDescription>
              Cannot read browser storage. Saving is disabled to protect existing plans.
            </AlertDescription>
          </Alert>
        )}
        {notice && (
          <Alert
            className="absolute inset-x-4 top-16 z-10 ml-auto w-auto max-w-sm"
            variant="destructive"
          >
            <AlertDescription>{notice}</AlertDescription>
            <AlertAction>
              <Button size="icon-xs" variant="ghost" aria-label="Dismiss" onClick={() => tell("")}>
                <X />
              </Button>
            </AlertAction>
          </Alert>
        )}
        <div className="@container flex h-14 shrink-0 items-center gap-2 border-b px-4">
          {current ? (
            <Sections
              key={active + "/" + current.id}
              details={<CourseDetails current={current} term={term} />}
              course={current}
              ids={expandedCourse.item.sections}
              selected={selected}
              readonly={!!shared}
              show={show}
              pick={(s) => edit(choose(plan, current, s))}
            />
          ) : (
            <div className="flex-1 text-sm text-muted-foreground">
              {courses.length ? "Select a course to see sections" : "Add a course to see sections"}
            </div>
          )}
          <Button
            size="sm"
            className="crop-toggle @max-lg:size-8 @max-lg:p-0"
            variant="outline"
            title="Crop schedule"
            aria-pressed={crop}
            onClick={toggleCrop}
          >
            <Crop />
            <span className="@max-lg:sr-only">Crop</span>
          </Button>
        </div>
        <div className="canvas">
          <Week
            crop={crop}
            bounds={bounds}
            items={preview ? slots(plan, all, preview) : selected}
            open={(m) => focusSection(m.course, m.section)}
          />
        </div>
        {printing && (
          <div inert className="offscreen">
            <div ref={paper}>
              <Week crop={crop} items={selected} title={"sabaq / " + name + " / " + term} />
            </div>
          </div>
        )}
      </SidebarInset>
    </SidebarProvider>
  );
}
