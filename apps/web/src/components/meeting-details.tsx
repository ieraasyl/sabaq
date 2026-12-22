import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import type { Section } from "@sabaq/shared";
import {
  commonLabel,
  componentLabels,
  dateRange,
  enrollment,
  grouped,
  instructorLabel,
  roomLabel,
} from "@/lib/format";

function SectionRows({ section, showDates }: { section: Section; showDates: boolean }) {
  const meetings = grouped(section);
  const instructor = commonLabel(section.meetings, (m) => instructorLabel(m.faculty));
  const seats = commonLabel(section.meetings, enrollment);
  const dates = showDates && commonLabel(section.meetings, dateRange);
  return (
    <TableBody className="border-b last:border-0 max-md:block max-md:py-2">
      {meetings.map(({ m, time }, i) => (
        <TableRow
          key={i}
          className="border-0 max-md:grid max-md:grid-cols-[3rem_minmax(0,1fr)_auto] max-md:gap-x-2 max-md:not-first:mt-2"
        >
          {i === 0 && (
            <TableHead
              scope="row"
              rowSpan={meetings.length}
              className="h-auto py-2 align-top max-md:p-0"
            >
              {section.id}
            </TableHead>
          )}
          {(!instructor || i === 0) && (
            <TableCell
              rowSpan={instructor ? meetings.length : 1}
              className="py-2 align-top whitespace-normal max-md:col-start-2 max-md:row-start-1 max-md:p-0 max-md:font-medium"
            >
              {instructorLabel(m.faculty)}
            </TableCell>
          )}
          <TableCell className="py-2 align-top whitespace-normal tabular-nums max-md:col-span-2 max-md:col-start-2 max-md:p-0">
            {m.online ? "No scheduled time" : time}
            {showDates && (!dates || i === 0) && (
              <div className="text-xs text-muted-foreground">{dateRange(m)}</div>
            )}
          </TableCell>
          <TableCell className="py-2 align-top whitespace-normal max-md:col-span-2 max-md:col-start-2 max-md:p-0 max-md:text-muted-foreground">
            {m.online ? "Online" : roomLabel(m.room)}
          </TableCell>
          {(!seats || i === 0) && (
            <TableCell
              rowSpan={seats ? meetings.length : 1}
              className="py-2 text-right align-top text-muted-foreground tabular-nums max-md:col-start-3 max-md:row-start-1 max-md:p-0"
            >
              {enrollment(m)}
            </TableCell>
          )}
        </TableRow>
      ))}
    </TableBody>
  );
}

export function MeetingDetails({
  sections,
  showDates,
  semester,
  fallback,
}: {
  sections: Array<Section>;
  showDates: boolean;
  semester?: React.ReactNode;
  fallback?: React.ReactNode;
}) {
  const groups = new Map<string, Array<Section>>();
  for (const section of sections) {
    const group = groups.get(section.component) ?? [];
    group.push(section);
    groups.set(section.component, group);
  }
  const tables = [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([component, items]) => {
      const label = componentLabels.get(component);
      return { component, items, heading: label ? label + "s" : component };
    });
  return (
    <div aria-label="All sections" role="group">
      <div className="flex items-center justify-between gap-2">
        {tables.length ? <h3 className="font-semibold">{tables[0].heading}</h3> : fallback}
        {semester}
      </div>
      {tables.map(({ component, heading, items }, index) => (
        <section key={component} className="min-w-0">
          {index > 0 && <h3 className="mt-5 font-semibold">{heading}</h3>}
          <Table aria-label={heading} className="table-fixed max-md:block">
            <TableHeader className="max-md:sr-only">
              <TableRow className="*:h-9 *:text-muted-foreground">
                <TableHead className="w-20">Section</TableHead>
                <TableHead>Instructor</TableHead>
                <TableHead className="w-1/3">Schedule</TableHead>
                <TableHead className="w-1/6">Room</TableHead>
                <TableHead className="w-32 text-right">Enrolled / seats</TableHead>
              </TableRow>
            </TableHeader>
            {items
              .toSorted((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }))
              .map((section) => (
                <SectionRows key={section.id} section={section} showDates={showDates} />
              ))}
          </Table>
        </section>
      ))}
    </div>
  );
}
