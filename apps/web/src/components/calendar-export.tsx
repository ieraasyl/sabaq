import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Download, ExternalLink, TriangleAlert } from "lucide-react";
import { eventColors } from "@sabaq/shared";
import type { Slot } from "@sabaq/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { prepareCalendar } from "@/lib/export";
import { eventFill, meetingTime } from "@/lib/format";

const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const dateLabel = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const reminders = [
  { value: "none", label: "None" },
  ...[5, 10, 15, 30, 60].map((minutes) => ({
    value: String(minutes),
    label: minutes === 60 ? "1 hour before" : `${minutes} minutes before`,
  })),
];
function savedReminder() {
  try {
    const value = localStorage.getItem("sabaq.reminder");
    return reminders.some((r) => r.value === value) ? value! : "10";
  } catch {
    return "10";
  }
}

export function CalendarExport({
  term,
  name,
  selected,
  missing,
  close,
}: {
  term: string;
  name: string;
  selected: Array<Slot>;
  missing: Array<string>;
  close: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [downloaded, setDownloaded] = useState(false);
  const [reminder, setReminder] = useState(savedReminder);
  const plan = prepareCalendar(term, name, selected, missing);
  function download() {
    plan.download(reminder === "none" ? null : Number(reminder));
    setDownloaded(true);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(value) => {
        if (!value) {
          close();
        }
      }}
    >
      <DialogContent className="max-h-[90dvh] grid-cols-1 gap-4 overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="pr-9">
            {downloaded ? "Import into Google Calendar" : "Export to Google Calendar"}
          </DialogTitle>
          {downloaded && (
            <DialogDescription className="sr-only">
              <span role="status">Calendar downloaded</span>
            </DialogDescription>
          )}
        </DialogHeader>
        {downloaded ? (
          <ImportGuide plan={plan} download={download} />
        ) : (
          <ExportPreview
            plan={plan}
            download={download}
            reminder={reminder}
            setReminder={(value) => {
              setReminder(value);
              try {
                localStorage.setItem("sabaq.reminder", value);
              } catch {
                // Keep the reminder in memory when storage is unavailable.
              }
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

type StepProps = { plan: ReturnType<typeof prepareCalendar>; download: () => void };

function CourseList({ label, children }: { label: string; children: React.ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  const [more, setMore] = useState(false);

  useLayoutEffect(() => {
    const list = viewport.current!;
    function update() {
      const distance = list.scrollHeight - list.clientHeight;
      setOverflow(distance > 1);
      setMore(distance - list.scrollTop > 1);
    }
    update();
    const observer = new ResizeObserver(update);
    observer.observe(list);
    observer.observe(content.current!);
    list.addEventListener("scroll", update);
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", update);
    };
  }, []);

  return (
    <div className="mt-2 grid min-w-0">
      <div className="relative">
        <div
          ref={viewport}
          className="max-h-[min(18rem,40dvh)] overflow-y-auto motion-safe:scroll-smooth"
          tabIndex={overflow ? 0 : undefined}
          role="region"
          aria-label={label}
        >
          <div ref={content}>{children}</div>
        </div>
        {more && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-linear-to-t from-popover to-transparent" />
        )}
      </div>
      {overflow && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            const list = viewport.current!;
            list.scrollTo({ top: more ? list.scrollTop + list.clientHeight - 24 : 0 });
          }}
        >
          {more ? <ChevronDown data-icon="inline-start" /> : <ChevronUp data-icon="inline-start" />}
          {more ? "Show more" : "Back to top"}
        </Button>
      )}
    </div>
  );
}

function ExportPreview({
  plan,
  download,
  reminder,
  setReminder,
}: StepProps & { reminder: string; setReminder: (value: string) => void }) {
  const { courses, peak, varies, start, end, series, omitted } = plan;
  const sameYear = new Date(start).getUTCFullYear() === new Date(end).getUTCFullYear();
  return (
    <>
      {peak > 0 && (
        <div className="grid min-w-0 gap-1">
          <p className="font-medium">
            {courses.length} {courses.length === 1 ? "course" : "courses"}, {varies && "up to "}
            {peak} {peak === 1 ? "meeting" : "meetings"} per week
          </p>
          <p className="text-muted-foreground">
            {(sameYear ? shortDate : dateLabel).format(start)} to {dateLabel.format(end)}
          </p>
          <CourseList label="Scheduled meetings">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="h-9 pl-0">Section</TableHead>
                  <TableHead className="h-9">Schedule</TableHead>
                  <TableHead className="h-9 pr-0">Room</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {series.map(({ key, meeting: m, weekdays, location }) => (
                  <TableRow key={key} className="hover:bg-transparent">
                    <TableCell className="py-2 pl-0 font-medium">
                      <span className="flex items-center gap-2">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: eventFill(m.color) }}
                        />
                        {m.label}
                      </span>
                    </TableCell>
                    <TableCell className="py-2 text-muted-foreground tabular-nums">
                      {weekdays.map((day) => day.slice(0, 3)).join(", ")}
                      <div>{meetingTime(m)}</div>
                    </TableCell>
                    <TableCell className="py-2 pr-0 whitespace-normal text-muted-foreground">
                      {location}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CourseList>
        </div>
      )}
      {omitted.length > 0 && (
        <Alert>
          <TriangleAlert />
          <AlertTitle>Excluded from export</AlertTitle>
          <AlertDescription>
            {omitted.join(", ")}. These meetings are unavailable, have no scheduled time or fall on
            breaks and holidays.
          </AlertDescription>
        </Alert>
      )}
      {peak === 0 ? (
        <p>Select a section with scheduled dates and times to export classes.</p>
      ) : (
        <>
          <Field orientation="horizontal">
            <FieldLabel htmlFor="export-reminder">Reminder</FieldLabel>
            <Select
              value={reminder}
              onValueChange={(value) => {
                if (value !== null) {
                  setReminder(value);
                }
              }}
            >
              <SelectTrigger id="export-reminder" size="sm" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {reminders.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Button onClick={download}>
            <Download data-icon="inline-start" />
            Download calendar (.ics)
          </Button>
        </>
      )}
    </>
  );
}

function ImportGuide({ plan, download }: StepProps) {
  const { courses, semester } = plan;
  const importLink = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    importLink.current?.focus();
  }, []);
  return (
    <>
      <ol className="grid list-decimal gap-1 pl-5">
        <li>
          Create a calendar such as <strong>{semester}</strong> to hide or remove the whole term
          later.
        </li>
        <li>
          In import settings, select the file, choose that calendar and click{" "}
          <strong>Import</strong>.
        </li>
      </ol>
      <a
        ref={importLink}
        className={buttonVariants()}
        href="https://calendar.google.com/calendar/r/settings/export"
        target="_blank"
        rel="noopener noreferrer"
      >
        Open import settings <ExternalLink data-icon="inline-end" />
      </a>
      <section className="grid gap-1">
        <h3 className="font-medium">Match your course colors</h3>
        <p className="text-muted-foreground">
          Open a class and click Edit. Pick its color next to the calendar name, then save and
          choose <strong>All events</strong>.
        </p>
        <CourseList label="Course colors">
          <ul className="divide-y">
            {courses.map((m) => (
              <li key={m.course} className="flex items-center justify-between gap-3 py-2">
                {m.code}
                <span className="flex items-center gap-2">
                  <span
                    className="size-3 rounded-full"
                    style={{ backgroundColor: eventFill(m.color) }}
                  />
                  {eventColors[m.color].name}
                </span>
              </li>
            ))}
          </ul>
        </CourseList>
      </section>
      <Button variant="ghost" onClick={download}>
        Download again
      </Button>
    </>
  );
}
