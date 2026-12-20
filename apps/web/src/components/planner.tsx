import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { Alert, AlertDescription, AlertAction } from "@/components/ui/alert";
import { lazy, Suspense, useEffect, useState, useRef, useMemo } from "react";
import { flushSync } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { choose, conflictsFor, courseColors, maxPlanCourses, slots } from "@sabaq/shared";
import type { Course, Plan, Section } from "@sabaq/shared";
import { sameClasses } from "@sabaq/shared/changes";
import { Spinner } from "@/components/ui/spinner";
import type { SectionRef } from "@sabaq/shared/scheduling";
import { Crop, WandSparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCourseDirectory } from "@/hooks/use-course-directory";
import { CalendarExport } from "./calendar-export";
import { exportPng } from "@/lib/export";
import { usePlans } from "@/hooks/use-plans";
import { usePriorities } from "@/hooks/use-priorities";
import { useSeenSections } from "@/hooks/use-seen-sections";
import { CourseSidebar } from "./course-sidebar";
import { PlannerHeader } from "./planner-header";
import { CourseDetails } from "./course-details";
import { Sections } from "./section-toolbar";
import { PlanChanges } from "./plan-changes";
import { PlanDialog } from "./plan-dialog";
import type { Action } from "./plan-dialog";
import { Week, gridBounds } from "./weekly-calendar";
const Generator = lazy(async () => ({ default: (await import("./generator")).Generator }));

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

  const [session, setSession] = useState<{ catalog: Array<Course>; lock?: SectionRef } | null>(
    null,
  );
  const [generated, setGenerated] = useState<Plan | null>(null);
  const [repair, setRepair] = useState<SectionRef | null>(null);
  const library = usePlans(
    shared,
    () => {
      setRepair(null);
      tell("");
      show("");
    },
    tell,
  );
  const { plan, active, edit } = library;
  const { term, name } = plan;
  const displayed = generated ?? plan;
  const { courses } = displayed;
  const readonly = !!shared || !!session;
  const [detailsOpen, setDetailsOpen] = useState(false);
  const { catalog, directory } = useCourseDirectory(term, detailsOpen);
  const all = catalog.data?.courses ?? [];
  const queryClient = useQueryClient();
  const version = catalog.data?.info?.version;
  const lastVersion = useRef<string | undefined>(undefined);
  useEffect(() => {
    const prior = lastVersion.current;
    lastVersion.current = version;
    if (prior && version && prior !== version) {
      void queryClient.invalidateQueries({ queryKey: ["changes", term] });
    }
  }, [queryClient, term, version]);
  const { changes, dismiss } = useSeenSections({
    plan,
    plans: library.plans,
    catalog: all,
    enabled: !shared && library.available,
  });
  const priorities = usePriorities(plan, library.plans, all, !shared && library.available);
  const bounds = useMemo(
    () =>
      gridBounds(catalog.data?.courses.flatMap((c) => c.sections.flatMap((s) => s.meetings)) ?? []),
    [catalog.data?.courses],
  );
  const colors = courseColors(courses);
  const chosen = courses.map((item, index) => ({
    item,
    c: all.find((c) => c.id === item.id),
    color: colors[index],
  }));
  const selected = slots(displayed, all);
  const missing = chosen.some(
    ({ item, c }) => !c || item.sections.some((id) => !c.sections.some((s) => s.id === id)),
  );
  const generateButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (!session && !action && restoreFocus.current) {
      restoreFocus.current = false;
      generateButton.current?.focus();
      // Narrow layouts hide the button and offer the action in the header menu.
      if (document.activeElement !== generateButton.current) {
        menuButton.current?.focus();
      }
    }
  }, [session, action]);

  function generate(lock?: SectionRef) {
    if (missing) {
      tell("Remove unavailable courses or sections before generating schedules.");
      return;
    }
    show("");
    setRepair(null);
    restoreFocus.current = true;
    setSession({ catalog: all, lock });
  }

  function closeGenerator() {
    setSession(null);
    setGenerated(null);
    show("");
  }

  if (session && session.catalog !== all && sameClasses(session.catalog, all)) {
    setSession({ ...session, catalog: all });
  } else if (session && session.catalog !== all) {
    closeGenerator();
    ask(null);
    tell("The catalog changed. Generate schedules again to use the latest sections.");
  }

  function replace(course: Course, section: Section) {
    if (readonly || courses.find((item) => item.id === course.id)?.sections.includes(section.id)) {
      return;
    }
    const conflicts = conflictsFor(course, section, selected);
    if (edit(choose(plan, course, section))) {
      expand(course.id);
      if (conflicts.length && !missing) {
        setRepair({ courseId: course.id, sectionId: section.id });
      }
    }
  }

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

  const canGenerate = !readonly && courses.length > 0 && !!catalog.data;

  return (
    <SidebarProvider
      className="h-dvh min-h-0 overflow-hidden"
      style={{ "--sidebar-width": "19rem" } as React.CSSProperties}
    >
      <CourseSidebar
        key={term}
        priorities={priorities}
        info={catalog.data?.info}
        failed={catalog.isRefetchError}
        catalog={all}
        chosen={chosen}
        current={expanded}
        readonly={readonly}
        loading={catalog.isPending}
        retry={() => void catalog.refetch()}
        open={(id, section) => {
          if (!readonly && id && !courses.some((x) => x.id === id)) {
            if (courses.length >= maxPlanCourses) {
              tell(`A plan can hold up to ${maxPlanCourses} courses.`);
              return;
            }
            if (!edit({ courses: [...courses, { id, sections: [] }] })) {
              return;
            }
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
        {session ? (
          <Suspense
            fallback={
              <div className="flex h-14 items-center gap-2 px-4" role="status">
                <Spinner /> Loading schedule generator
              </div>
            }
          >
            <Generator
              plan={plan}
              catalog={session.catalog}
              initialLock={session.lock}
              onPreview={setGenerated}
              onClose={closeGenerator}
              onSave={(result) =>
                ask({
                  title: "Save generated schedule",
                  description: "Your original plan stays unchanged.",
                  name: name.slice(0, 88) + " alternative",
                  confirm: "Save",
                  submit: (label) => {
                    if (library.create({ ...result, name: label })) {
                      closeGenerator();
                    }
                  },
                })
              }
            />
          </Suspense>
        ) : (
          <PlannerHeader
            menuButton={menuButton}
            generate={canGenerate ? () => generate() : undefined}
            library={library}
            shared={!!shared}
            ask={ask}
            tell={tell}
            png={png}
            ics={() => setExporting(true)}
          />
        )}
        {!session && priorities.changes.length > 0 && (
          <section
            aria-label="Priority changes"
            className="flex max-h-[22dvh] shrink-0 flex-wrap items-start justify-between gap-3 overflow-y-auto border-b px-4 py-2 text-sm"
          >
            <div role="status">
              <strong>Registration priorities changed</strong>
              {priorities.changes.map((change) => (
                <p key={change.id}>
                  {change.code} changed from {change.before} to {change.after}
                </p>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={priorities.dismiss}>
              Dismiss priority changes
            </Button>
          </section>
        )}
        {!session && changes.length > 0 && (
          <PlanChanges changes={changes} open={focusSection} dismiss={dismiss} />
        )}
        {repair && (
          <div
            role="status"
            className="flex flex-wrap items-center gap-2 border-b px-4 py-2 text-sm"
          >
            <span>This section overlaps another class.</span>
            <Button size="sm" variant="outline" onClick={() => generate(repair)}>
              Find alternatives
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Keep conflict"
              onClick={() => setRepair(null)}
            >
              <X />
            </Button>
          </div>
        )}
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
              details={
                <CourseDetails
                  current={current}
                  directory={directory}
                  priorities={priorities.results}
                  onOpenChange={setDetailsOpen}
                />
              }
              course={current}
              ids={expandedCourse.item.sections}
              selected={selected}
              readonly={readonly}
              show={show}
              pick={(s) => {
                if (expandedCourse.item.sections.includes(s.id)) {
                  edit(choose(plan, current, s));
                } else {
                  replace(current, s);
                }
              }}
            />
          ) : (
            <div className="flex-1 text-sm text-muted-foreground">
              {courses.length ? "Select a course to see sections" : "Add a course to see sections"}
            </div>
          )}
          {canGenerate && (
            <Button
              ref={generateButton}
              size="sm"
              variant="outline"
              title="Generate schedules"
              className="@max-3xl:size-8 @max-3xl:p-0 @max-2xl:hidden"
              onClick={() => generate()}
            >
              <WandSparkles />
              <span className="@max-3xl:sr-only">Generate schedules</span>
            </Button>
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
            changed={
              session ? undefined : new Set(changes.map((c) => c.courseId + "/" + c.section.id))
            }
            items={preview && !session ? slots(plan, all, preview) : selected}
            switcher={readonly ? undefined : { plan, catalog: all, replace }}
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
