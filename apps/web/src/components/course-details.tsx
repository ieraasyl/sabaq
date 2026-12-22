import { ArrowLeft, ArrowRight, ExternalLink, Info } from "lucide-react";
import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import { cn } from "cn";
import { createTabsController } from "@ui-sdk/core/tabs";
import { useQuery } from "@tanstack/react-query";
import type { Course } from "@sabaq/shared";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  DialogHeader,
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import type { PriorityMatch } from "@sabaq/shared/priorities";
import type { CatalogEntry, Directory } from "@/lib/course-directory";
import { courseLinks } from "@/lib/course-links";
import { commonLabel, dateRange, semesterName } from "@/lib/format";
import { MeetingDetails } from "./meeting-details";
const RegistrationRules = lazy(() => import("./registration-rules"));

const schedules = import.meta.glob<Array<Course>>("../../../../data/history/schedule-*.json", {
  import: "default",
});

type CourseVisit = {
  id: string;
  semester?: string;
  tab?: "sections" | "rules";
  scrollTop?: number;
};

export function CourseDetails({
  current: root,
  directory,
  priorities,
  open,
  onOpenChange,
}: {
  current: CatalogEntry;
  directory: Directory;
  priorities?: Map<string, PriorityMatch>;
  open?: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [path, setPath] = useState<Array<CourseVisit>>([]);
  const [index, setIndex] = useState(0);
  const [tabs] = useState(() => createTabsController());
  const [semester, setSemester] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const sectionsPanel = useRef<HTMLDivElement>(null);
  const rulesPanel = useRef<HTMLDivElement>(null);
  const visit = path[index];
  const current = directory.courses.get(visit?.id ?? "") ?? root;
  const previous = directory.courses.get(path[index - 1]?.id ?? "");
  const next = directory.courses.get(path[index + 1]?.id ?? "");

  function navigate(target: string | number) {
    const sectionsOpen = sectionsPanel.current && tabs.getValue() === "sections";
    const entries = [...path];
    entries[index] = {
      id: current.id,
      semester,
      tab: sectionsOpen ? "sections" : "rules",
      scrollTop: (sectionsOpen ? sectionsPanel : rulesPanel).current?.scrollTop,
    };

    if (typeof target === "string") {
      // A linked course starts a new branch. Reuse earlier visits for reciprocal links.
      entries.length = index + 1;
      const earlier = entries.findIndex((entry) => entry.id === target);
      if (earlier < 0) {
        entries.push({ id: target });
      } else {
        entries.length = earlier + 1;
      }
    }
    const destination = typeof target === "number" ? target : entries.length - 1;
    setPath(entries);
    setIndex(destination);
    setSemester(entries[destination].semester ?? "");
  }

  useLayoutEffect(() => {
    if (visit) {
      heading.current?.focus({ preventScroll: true });
      const panel = visit.tab === "sections" ? sectionsPanel.current : rulesPanel.current;
      if (panel) {
        panel.scrollTop = visit.scrollTop ?? 0;
      }
    }
  }, [visit]);

  const live = "sections" in current;
  const past = directory.scheduled(current);
  const activeTerm = semesterName(directory.term);
  const options = live ? [activeTerm] : [];
  for (const { term } of past) {
    options.push(term);
  }
  const selected = semester || options[0];
  const archive = past.find(({ term }) => term === selected);
  const schedule = useQuery({
    queryKey: ["schedule", archive?.id],
    queryFn: () => schedules[`../../../../data/history/schedule-${archive?.id}.json`](),
    enabled: !!archive,
    staleTime: Infinity,
  });
  const offering = archive
    ? schedule.data?.find((course) => course.code === archive.code)
    : live
      ? current
      : undefined;
  const credits = offering ?? (live ? current : current.listing);
  const links = courseLinks(
    archive ? archive.term.toLowerCase().replace(" ", "-") : directory.term,
    offering ?? { code: archive?.code ?? current.code },
  );
  const dates =
    offering &&
    commonLabel(
      offering.sections.flatMap((section) => section.meetings),
      dateRange,
    );
  const rulesLabel = (
    <>
      Registration rules
      {!live && current.listing && <span className="font-normal"> ({current.listing.term})</span>}
    </>
  );
  const rules = (live || current.listing || directory.related.has(current.id)) && (
    <Suspense fallback={<Spinner aria-label="Loading rules" />}>
      <RegistrationRules
        course={current}
        directory={directory}
        priority={priorities?.get(current.id)}
        visit={navigate}
      />
    </Suspense>
  );
  const multipleTerms = options.length > 1;
  const semesterControl = multipleTerms ? (
    <Select
      value={selected}
      onOpenChange={(open) => {
        if (open && rules) {
          tabs.select("sections");
        }
      }}
      onValueChange={(value) => value && setSemester(value)}
    >
      <SelectTrigger
        aria-label="Semester"
        size="sm"
        className="relative col-start-3 row-start-1 max-h-6 gap-0.5 justify-self-center bg-transparent px-1 py-0 hover:bg-foreground/5 hover:text-foreground max-sm:text-xs max-[30rem]:col-start-1 max-[30rem]:self-end [&_svg]:size-3.5"
      >
        <SelectValue>{() => (rules ? `(${selected})` : selected)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map((term) => (
            <SelectItem key={term} value={term}>
              {term}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  ) : (
    !live && <span className="text-muted-foreground">{selected}</span>
  );
  const sections = options.length > 0 && (
    <MeetingDetails
      sections={offering?.sections ?? []}
      showDates={!dates}
      semester={!rules && semesterControl}
      fallback={
        archive && schedule.isPending ? (
          <Spinner aria-label="Loading sections" />
        ) : (
          <p>Schedule unavailable.</p>
        )
      }
    />
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(open) => {
        if (!open) {
          setPath([]);
          setIndex(0);
          setSemester("");
        }
        onOpenChange(open);
      }}
    >
      {open === undefined && (
        <DialogTrigger
          render={
            <Button
              size="sm"
              variant="outline"
              title="Course details"
              className="@max-lg:size-8 @max-lg:p-0"
            />
          }
        >
          <Info className="@lg:hidden" />
          <span className="@max-lg:sr-only">Course details</span>
        </DialogTrigger>
      )}
      <DialogContent className="h-[85dvh] grid-cols-1 grid-rows-[auto_minmax(0,1fr)] gap-4 overflow-hidden p-4 sm:max-w-[min(56rem,calc(100%-2rem))] sm:p-6">
        <DialogHeader className="gap-1 sm:gap-0">
          <div className="absolute top-4 right-15 flex gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={!previous}
              title={previous ? `Back to ${previous.code}` : "Back"}
              onClick={() => navigate(index - 1)}
            >
              <ArrowLeft />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={!next}
              title={next ? `Forward to ${next.code}` : "Forward"}
              onClick={() => navigate(index + 1)}
            >
              <ArrowRight />
            </Button>
          </div>
          <div
            key={current.id}
            className="flex h-23 flex-col overflow-y-auto min-[30rem]:block min-[30rem]:h-11 min-[30rem]:pr-31 sm:pr-29"
          >
            <DialogTitle
              ref={heading}
              tabIndex={-1}
              className="shrink-0 leading-5 tabular-nums outline-none max-[30rem]:py-1.5 max-[30rem]:before:float-right max-[30rem]:before:h-5 max-[30rem]:before:w-31 min-[30rem]:mr-3 min-[30rem]:inline"
            >
              {current.code}
            </DialogTitle>
            <DialogDescription className="max-[30rem]:overflow-y-auto min-[30rem]:inline">
              {current.title}
              {credits && (
                <span className="max-[30rem]:block">
                  <span className="max-[30rem]:hidden"> / </span>
                  {credits.credits} ECTS / {credits.us} US credits
                </span>
              )}
            </DialogDescription>
          </div>
          <div className="flex h-8 items-center gap-2">
            {links.map(({ label, site, href }) => (
              <a
                key={site}
                className={buttonVariants({
                  variant: "outline",
                  size: "sm",
                  className: "max-sm:px-1 max-sm:text-xs",
                })}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                title={`Open ${site} in a new tab`}
              >
                {label}
                <span className="sr-only"> on {site} (opens in a new tab)</span>
                <ExternalLink className="size-4 max-sm:size-3" />
              </a>
            ))}
          </div>
        </DialogHeader>
        {sections && rules ? (
          <Tabs
            key={current.id}
            controller={tabs}
            defaultValue={visit ? (visit.tab ?? "rules") : "sections"}
            className="min-h-0 min-w-0 gap-4"
          >
            {/* The picker shares the Sections column but stays outside the tablist for keyboard navigation. */}
            <div className="grid h-9 shrink-0 grid-cols-[1fr_auto_auto_1fr_50%] items-center rounded-full bg-muted p-1 text-muted-foreground has-[[role=tablist]>div>[data-selected]]:text-foreground max-[30rem]:h-14 max-[30rem]:grid-cols-2">
              <TabsList
                aria-label="Course details"
                className="col-span-full row-start-1 grid h-full! w-full grid-cols-subgrid p-0"
              >
                <div className="relative col-span-4 grid h-full grid-cols-subgrid items-center rounded-full has-aria-selected:bg-background has-aria-selected:shadow-sm max-[30rem]:col-span-1 dark:has-aria-selected:bg-input/30">
                  <TabsTrigger
                    value="sections"
                    className={cn(
                      "static col-start-2 h-full gap-1 bg-transparent! px-0 py-0 before:absolute before:inset-0 max-sm:text-xs max-[30rem]:col-start-1 max-[30rem]:flex-col max-[30rem]:gap-2 data-selected:font-semibold",
                      multipleTerms && "max-[30rem]:h-6 max-[30rem]:self-start",
                    )}
                  >
                    Sections
                    {!live && !multipleTerms && <span className="font-normal">({selected})</span>}
                  </TabsTrigger>
                </div>
                <TabsTrigger
                  value="rules"
                  className="h-full min-w-0 gap-1 py-0 max-sm:px-1 max-sm:text-xs max-[30rem]:flex-col max-[30rem]:gap-2 data-selected:font-semibold data-selected:shadow-sm"
                >
                  {rulesLabel}
                </TabsTrigger>
              </TabsList>
              {multipleTerms && semesterControl}
            </div>
            <TabsContent
              ref={sectionsPanel}
              value="sections"
              keepMounted
              className="min-h-0 flex-auto overflow-y-auto"
            >
              {sections}
            </TabsContent>
            <TabsContent
              ref={rulesPanel}
              value="rules"
              className="min-h-0 flex-auto overflow-y-auto"
            >
              {rules}
            </TabsContent>
          </Tabs>
        ) : (
          <div key={current.id} ref={rulesPanel} className="min-h-0 overflow-y-auto">
            {!sections && <h3 className="mb-3 font-semibold">{rulesLabel}</h3>}
            {sections || rules}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
