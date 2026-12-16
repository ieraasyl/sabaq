import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ArrowLeft, Ban, ChevronLeft, ChevronRight, Lock, SlidersHorizontal } from "lucide-react";
import { days } from "@sabaq/shared";
import type { Course, Plan, Section } from "@sabaq/shared";
import type {
  GenerationRequest,
  GenerationResult,
  Metrics,
  Ranking,
  SectionRef,
} from "@sabaq/shared/scheduling";
import { useGenerator } from "@/hooks/use-generator";
import { clock, componentLabels, dayName, grouped, instructorLabel } from "@/lib/format";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Field, FieldDescription, FieldLabel, FieldTitle } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type ComponentRef = { courseId: string; component: string };
type Settings = {
  ranking: Ranking;
  daysOff: Array<string>;
  earliest: string;
  latest: string;
  locked: Array<SectionRef>;
  excluded: Array<SectionRef>;
  skipped: Array<ComponentRef>;
  thorough: boolean;
};

const rankings: Array<{ value: Ranking; label: string }> = [
  { value: "compact", label: "Fewest gaps" },
  { value: "free-days", label: "Most free days" },
  { value: "late-start", label: "Latest start" },
  { value: "earliest-finish", label: "Earliest finish" },
  { value: "minimal-change", label: "Fewest changes" },
];
const hours = (from: number, to: number) => [
  { value: "any", label: "Any time" },
  ...Array.from({ length: to - from + 1 }, (_, i) => {
    const minutes = (from + i) * 60;
    return { value: String(minutes), label: clock(minutes) };
  }),
];
const startHours = hours(9, 15);
const endHours = hours(12, 21);

const plural = (n: number, noun: string) =>
  n.toLocaleString("en-US") + " " + noun + (n === 1 ? "" : "s");
const componentName = (component: string) => componentLabels.get(component) ?? component;
const componentsOf = (course: Course) => [...new Set(course.sections.map((s) => s.component))];
const matches = (ref: SectionRef, course: Course, section: Section) =>
  ref.courseId === course.id && ref.sectionId === section.id;

function initialSettings(plan: Plan, courses: Array<Course>, lock?: SectionRef): Settings {
  return {
    ranking: lock ? "minimal-change" : "compact",
    daysOff: [],
    earliest: "any",
    latest: "any",
    locked: lock ? [lock] : [],
    excluded: [],
    // A repair keeps the shape of the plan instead of filling in components never chosen.
    skipped: lock
      ? courses.flatMap((course) => {
          const chosen = plan.courses.find((item) => item.id === course.id)?.sections ?? [];
          return componentsOf(course)
            .filter(
              (component) =>
                !course.sections.some(
                  (s) =>
                    s.component === component &&
                    (chosen.includes(s.id) || matches(lock, course, s)),
                ),
            )
            .map((component) => ({ courseId: course.id, component }));
        })
      : [],
    thorough: false,
  };
}

function requestFor(plan: Plan, catalog: Array<Course>, settings: Settings): GenerationRequest {
  const { ranking, locked, excluded, skipped, daysOff, earliest, latest, thorough } = settings;
  return {
    plan: { term: plan.term, courses: plan.courses },
    catalog,
    ranking,
    locked,
    excluded,
    skipped,
    blocked: [
      ...daysOff.map((day) => ({ day, start: 0, end: 1440 })),
      ...days
        .split("")
        .flatMap((day) => [
          ...(earliest === "any" ? [] : [{ day, start: 0, end: Number(earliest) }]),
          ...(latest === "any" ? [] : [{ day, start: Number(latest), end: 1440 }]),
        ]),
    ],
    ...(thorough && { budget: 1_000_000 }),
  };
}

function describe({
  occupiedDays,
  gapMinutes,
  earliestStart,
  latestEnd,
  changedSelections,
}: Metrics) {
  return [
    plural(occupiedDays, "day"),
    gapMinutes ? plural(gapMinutes, "gap minute") : "no gaps",
    ...(earliestStart === null || latestEnd === null
      ? []
      : [clock(earliestStart) + " to " + clock(latestEnd)]),
    ...(changedSelections ? [plural(changedSelections, "changed section")] : []),
  ].join(", ");
}

function Choice<T extends string>({
  id,
  label,
  value,
  options,
  change,
}: {
  id: string;
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  change: (value: T) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        value={value}
        onValueChange={(next) => {
          if (next !== null && next !== value) {
            change(next);
          }
        }}
      >
        <SelectTrigger id={id} size="sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

function CourseOptions({
  course,
  settings,
  result,
  update,
}: {
  course: Course;
  settings: Settings;
  result: GenerationResult | null;
  update: (changes: Partial<Settings>) => void;
}) {
  const { locked, excluded, skipped } = settings;
  const locks = locked.filter((l) => l.courseId === course.id).length;
  const exclusions = excluded.filter((e) => e.courseId === course.id).length;
  const components = componentsOf(course);
  const omitted = components.filter((component) =>
    skipped.some((s) => s.courseId === course.id && s.component === component),
  );

  function include(component: string, included: boolean) {
    const outside = (ref: SectionRef) =>
      !course.sections.some((s) => s.component === component && matches(ref, course, s));
    const others = skipped.filter((s) => s.courseId !== course.id || s.component !== component);
    update({
      skipped: included ? others : [...others, { courseId: course.id, component }],
      locked: locked.filter(outside),
      excluded: excluded.filter(outside),
    });
  }
  function lock(section: Section, pressed: boolean) {
    // The solver treats locks as exact, so a component can hold only one.
    const others = locked.filter(
      (l) =>
        !course.sections.some((s) => s.component === section.component && matches(l, course, s)),
    );
    update({
      locked: pressed ? [...others, { courseId: course.id, sectionId: section.id }] : others,
      excluded: excluded.filter((e) => !matches(e, course, section)),
    });
  }
  function exclude(section: Section, pressed: boolean) {
    const others = excluded.filter((e) => !matches(e, course, section));
    update({
      excluded: pressed ? [...others, { courseId: course.id, sectionId: section.id }] : others,
      locked: locked.filter((l) => !matches(l, course, section)),
    });
  }
  function availability(section: Section, sections: Array<Section>) {
    if (excluded.some((e) => matches(e, course, section))) {
      return "Excluded";
    }
    const other = sections.find((s) => s !== section && locked.some((l) => matches(l, course, s)));
    if (other) {
      return other.id + " is locked";
    }
    if (!result) {
      return "";
    }
    const found = result.counts[course.id + "/" + section.id] ?? 0;
    if (result.exhaustive) {
      return found ? plural(found, "schedule") : "No schedules";
    }
    return found ? "At least " + plural(found, "schedule") : "None found yet";
  }

  return (
    <AccordionItem value={course.id}>
      <AccordionTrigger>
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          {course.code}
          {locks > 0 && <Badge variant="secondary">{locks} locked</Badge>}
          {exclusions > 0 && <Badge variant="secondary">{exclusions} excluded</Badge>}
          {omitted.length > 0 && <Badge variant="secondary">{omitted.length} skipped</Badge>}
        </span>
      </AccordionTrigger>
      <AccordionContent className="flex flex-col gap-4">
        {components.map((component) => {
          const skip = omitted.includes(component);
          const sections = course.sections
            .filter((s) => s.component === component)
            .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
          return (
            <div key={component}>
              <div className="flex items-center justify-between gap-2">
                <strong className="font-medium">{componentName(component)}</strong>
                <Toggle
                  size="sm"
                  variant="outline"
                  pressed={!skip}
                  aria-label={"Include " + course.code + " " + componentName(component)}
                  onPressedChange={(pressed) => include(component, pressed)}
                >
                  {skip ? "Skipped" : "Included"}
                </Toggle>
              </div>
              {!skip && (
                <ul className="mt-1 divide-y">
                  {sections.map((section) => {
                    const label = course.code + " " + section.id;
                    return (
                      <li key={section.id} className="flex items-center gap-2 py-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap justify-between gap-x-2">
                            <strong>{section.id}</strong>
                            <span className="text-muted-foreground tabular-nums">
                              {availability(section, sections)}
                            </span>
                          </div>
                          {grouped(section).map(({ m, time }, i) => (
                            <div key={i} className="text-muted-foreground">
                              {time} / {instructorLabel(m.faculty)}
                            </div>
                          ))}
                        </div>
                        <Toggle
                          size="sm"
                          aria-label={"Lock " + label}
                          title="Lock"
                          className="aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                          pressed={locked.some((l) => matches(l, course, section))}
                          onPressedChange={(pressed) => lock(section, pressed)}
                        >
                          <Lock />
                        </Toggle>
                        <Toggle
                          size="sm"
                          aria-label={"Exclude " + label}
                          title="Exclude"
                          className="aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                          pressed={excluded.some((e) => matches(e, course, section))}
                          onPressedChange={(pressed) => exclude(section, pressed)}
                        >
                          <Ban />
                        </Toggle>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </AccordionContent>
    </AccordionItem>
  );
}

export function Generator({
  plan,
  catalog,
  initialLock,
  onPreview,
  onSave,
  onClose,
}: {
  plan: Plan;
  catalog: Array<Course>;
  initialLock?: SectionRef;
  onPreview: (plan: Plan | null) => void;
  onSave: (plan: Plan) => void;
  onClose: () => void;
}) {
  const courses = plan.courses.flatMap((item) => catalog.find((c) => c.id === item.id) ?? []);
  const [settings, setSettings] = useState(() => initialSettings(plan, courses, initialLock));
  const [open, setOpen] = useState(true);
  const [viewing, setViewing] = useState(false);
  const [result, setResult] = useState<GenerationResult | null>(null);
  const [index, setIndex] = useState(0);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const { pending, error, run } = useGenerator();

  function search(next: Settings) {
    run(requestFor(plan, courses, next), (found) => {
      setResult(found);
      setIndex(0);
      onPreview(found?.results[0]?.plan ?? null);
    });
  }
  // Later searches start from the control that changed the settings.
  const start = useEffectEvent(() => search(settings));
  useEffect(() => start(), []);

  function update(changes: Partial<Settings>) {
    const next = { ...settings, thorough: false, ...changes };
    setSettings(next);
    search(next);
  }
  function show(next: number) {
    setIndex(next);
    onPreview(result!.results[next].plan);
  }
  function leave() {
    onPreview(null);
    onClose();
  }

  const results = result?.results ?? [];
  const current = results[index];
  const partial = !!result && !result.exhaustive;
  const total = result
    ? (partial ? "At least " : "") + plural(result.count, "schedule") + " found"
    : "";
  const problem = error || result?.reason;
  const teachingDays = days
    .split("")
    .filter((day) =>
      courses.some((c) => c.sections.some((s) => s.meetings.some((m) => m.day === day))),
    );
  const ranking = (id: string) => (
    <Choice
      id={id}
      label="Rank by"
      value={settings.ranking}
      options={rankings}
      change={(value) => update({ ranking: value, thorough: settings.thorough })}
    />
  );
  const recovery = error ? (
    <Button size="sm" variant="outline" onClick={() => search(settings)}>
      Try again
    </Button>
  ) : (
    partial &&
    !settings.thorough && (
      <Button size="sm" variant="outline" onClick={() => update({ thorough: true })}>
        Search longer
      </Button>
    )
  );
  const progress = pending ? (
    <span className="flex items-center gap-2">
      <Spinner /> Finding schedules
    </span>
  ) : (
    problem || total
  );

  return (
    <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2 text-sm">
      <Button size="sm" variant="ghost" className="-ml-2" onClick={leave}>
        <ArrowLeft />
        Back to plan
      </Button>
      <Button ref={settingsButton} size="sm" variant="outline" onClick={() => setOpen(true)}>
        <SlidersHorizontal />
        Settings
      </Button>
      {viewing && (
        <>
          {current && (
            <ButtonGroup aria-label="Generated schedules">
              <Button
                size="icon-sm"
                variant="outline"
                aria-label="Previous schedule"
                disabled={pending || index === 0}
                onClick={() => show(index - 1)}
              >
                <ChevronLeft />
              </Button>
              <Button
                size="icon-sm"
                variant="outline"
                aria-label="Next schedule"
                disabled={pending || index === results.length - 1}
                onClick={() => show(index + 1)}
              >
                <ChevronRight />
              </Button>
            </ButtonGroup>
          )}
          <div role="status" className="min-w-40 flex-1">
            {current && !pending ? (
              <>
                <strong>
                  {index + 1} of {results.length}
                </strong>
                {": "}
                {describe(current.metrics)}
              </>
            ) : (
              progress
            )}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <div className="[&_[data-slot=field-label]]:sr-only">{ranking("result-ranking")}</div>
            {current && (
              <Button size="sm" disabled={pending} onClick={() => onSave(current.plan)}>
                Save as plan
              </Button>
            )}
          </div>
          {!pending && (
            <div className="flex basis-full flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {current && (
                <>
                  <span>
                    {total}
                    {result!.count > results.length && ", showing the top " + results.length}.
                  </span>
                  {current.metrics.untimed > 0 && (
                    <span>
                      {plural(current.metrics.untimed, "section")} without a full timetable not
                      checked for overlaps.
                    </span>
                  )}
                  <span>Seats, prerequisites and registration priority are not checked.</span>
                </>
              )}
              {recovery}
            </div>
          )}
        </>
      )}
      <Sheet
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(value) => {
          if (!value && !viewing) {
            leave();
          }
        }}
      >
        <SheetContent
          className="data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
          finalFocus={() => settingsButton.current}
        >
          <SheetHeader>
            <SheetTitle>Generate schedules</SheetTitle>
            <SheetDescription>
              Find combinations without overlaps. Your plan stays unchanged.
            </SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 pb-2">
            {ranking("settings-ranking")}
            <div className="grid grid-cols-2 gap-4">
              <Choice
                id="earliest-start"
                label="No classes before"
                value={settings.earliest}
                options={startHours}
                change={(earliest) => update({ earliest })}
              />
              <Choice
                id="latest-finish"
                label="No classes after"
                value={settings.latest}
                options={endHours}
                change={(latest) => update({ latest })}
              />
            </div>
            <Field>
              <FieldTitle>Days off</FieldTitle>
              <ToggleGroup
                multiple
                variant="outline"
                size="sm"
                spacing={1}
                className="flex-wrap"
                aria-label="Days off"
                value={settings.daysOff}
                onValueChange={(daysOff) => update({ daysOff })}
              >
                {teachingDays.map((day) => (
                  <ToggleGroupItem key={day} value={day} aria-label={dayName({ day })}>
                    {dayName({ day }).slice(0, 3)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </Field>
            <Field>
              <FieldTitle>Courses</FieldTitle>
              <FieldDescription>
                Lock sections to keep, exclude ones to avoid and skip components to leave out.
                Counts show how many schedules use each section.
              </FieldDescription>
              <Accordion
                multiple
                aria-label="Courses"
                className="shrink-0"
                defaultValue={initialLock ? [initialLock.courseId] : []}
              >
                {courses.map((course) => (
                  <CourseOptions
                    key={course.id}
                    course={course}
                    settings={settings}
                    result={pending ? null : result}
                    update={update}
                  />
                ))}
              </Accordion>
            </Field>
          </div>
          <SheetFooter className="border-t">
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
              <div role="status">{progress}</div>
              {!pending && recovery}
            </div>
            <p className="text-xs text-muted-foreground">
              Sections without set times cannot be checked for overlaps. Seats, prerequisites and
              registration priority are not checked.
            </p>
            <Button
              disabled={!pending && !current}
              onClick={() => {
                setViewing(true);
                setOpen(false);
              }}
            >
              Generate schedules
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </header>
  );
}
