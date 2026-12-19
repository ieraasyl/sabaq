import { ExternalLink, Info } from "lucide-react";
import { lazy, Suspense } from "react";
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
import type { Course, Rule } from "@sabaq/shared";
import { courseLinks } from "@/lib/course-links";
import { commonLabel, dateRange } from "@/lib/format";
import { MeetingDetails } from "./meeting-details";
const RegistrationRules = lazy(() => import("./registration-rules"));

export function CourseDetails({
  current,
  rules,
  term,
  priority,
}: {
  priority?: PriorityMatch;
  current: Course;
  rules?: Array<Rule>;
  term: string;
}) {
  const links = courseLinks(term, current);
  const dates = commonLabel(
    current.sections.flatMap((section) => section.meetings),
    dateRange,
  );
  return (
    <Dialog>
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
      <DialogContent className="max-h-[85dvh] grid-rows-[auto_minmax(0,1fr)] gap-4 overflow-hidden p-4 sm:max-w-[min(56rem,calc(100%-2rem))] sm:p-6">
        <DialogHeader className="gap-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5 pr-9">
            <DialogTitle>{current.code}</DialogTitle>
            <DialogDescription>
              {current.title} / {current.credits} ECTS / {current.us} US credits
            </DialogDescription>
          </div>
          {links.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {links.map(({ label, site, href }) => (
                <a
                  key={site}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Open ${site} in a new tab`}
                >
                  {label}
                  <span className="sr-only"> on {site} (opens in a new tab)</span>
                  <ExternalLink data-icon="inline-end" />
                </a>
              ))}
            </div>
          )}
        </DialogHeader>
        <Tabs defaultValue="sections" className="min-h-0 min-w-0 gap-4">
          <TabsList aria-label="Course details" className="w-full shrink-0">
            <TabsTrigger
              value="sections"
              className="h-full min-w-0 py-0 max-sm:px-1 max-sm:text-xs data-selected:font-semibold data-selected:shadow-sm"
            >
              Sections
            </TabsTrigger>
            <TabsTrigger
              value="rules"
              className="h-full min-w-0 py-0 max-sm:px-1 max-sm:text-xs data-selected:font-semibold data-selected:shadow-sm"
            >
              Registration rules
            </TabsTrigger>
          </TabsList>
          <TabsContent value="sections" keepMounted className="min-h-0 flex-auto overflow-y-auto">
            <MeetingDetails sections={current.sections} showDates={!dates} />
          </TabsContent>
          <TabsContent value="rules" className="min-h-0 flex-auto overflow-y-auto">
            <Suspense fallback={<Spinner aria-label="Loading rules" />}>
              <RegistrationRules provided={rules} term={term} id={current.id} priority={priority} />
            </Suspense>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
