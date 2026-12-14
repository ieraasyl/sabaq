import { cva } from "class-variance-authority";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { croppedHours, days, layout, overlap } from "@sabaq/shared";
import type { Slot, Meeting } from "@sabaq/shared";
import { clock, dayName, weekdays, roomLabel, instructorLabel, meetingTime } from "@/lib/format";
export function gridBounds(meetings: Array<Meeting>) {
  let start = 8,
    end = 19,
    cols = 5;
  for (const m of meetings) {
    if (!m.day || m.a === null || m.b === null) {
      continue;
    }
    start = Math.min(start, Math.floor(m.a / 60));
    end = Math.max(end, Math.ceil(m.b / 60));
    cols = Math.max(cols, days.indexOf(m.day) + 1);
  }
  return { start, end, cols };
}
const eventVariants = cva("event", {
  variants: {
    state: { selected: null, preview: "preview" },
    conflict: { true: "clash" },
  },
});

function CalendarEvent({
  meeting: m,
  lane,
  count,
  start,
  conflict,
  open,
  print,
}: {
  meeting: Slot;
  lane: number;
  count: number;
  start: number;
  conflict: string;
  open?: (meeting: Slot) => void;
  print: boolean;
}) {
  const event = (
    <Button
      variant="ghost"
      type="button"
      className={eventVariants({
        state: m.preview ? "preview" : "selected",
        conflict: Boolean(conflict),
      })}
      aria-description={conflict || undefined}
      onClick={() => open?.(m)}
      style={{
        top: "calc(var(--hour) * " + (m.a! / 60 - start) + ")",
        height: "calc(var(--hour) * " + (m.b! - m.a!) / 60 + " - 2px)",
        left: (100 * lane) / count + "%",
        width: 100 / count + "%",
        background: "hsl(" + m.color + " 75% 94%)",
        color: "hsl(" + m.color + " 65% 25%)",
      }}
    >
      <b className="block truncate">
        {conflict ? "! " : ""}
        {m.label}
      </b>
      <span className="block truncate">{instructorLabel(m.faculty)}</span>
      <span className="block truncate">
        {meetingTime(m)} / {roomLabel(m.room)}
      </span>
    </Button>
  );
  if (print) {
    return event;
  }
  return (
    <Tooltip delay={250}>
      <TooltipTrigger render={event} />
      <TooltipContent className="whitespace-pre-line">
        {conflict ||
          [m.label, meetingTime(m), roomLabel(m.room), instructorLabel(m.faculty)].join(" / ")}
      </TooltipContent>
    </Tooltip>
  );
}

export function Week({
  items,
  crop = false,
  bounds,
  title,
  open,
}: {
  items: Array<Slot>;
  crop?: boolean;
  bounds?: ReturnType<typeof gridBounds>;
  title?: string;
  open?: (m: Slot) => void;
}) {
  const timed = items.filter((m) => m.day && m.a !== null && m.b !== null);
  const full = bounds ?? gridBounds(timed);
  const { cols } = full;
  const fitted = crop ? croppedHours(timed) : null;
  const { start, end } = fitted ?? full;
  return (
    <section
      className={title ? "paper" : "week"}
      style={
        fitted && !title ? ({ "--visible-hours": end - start } as React.CSSProperties) : undefined
      }
    >
      {title && <strong className="weekTitle">{title}</strong>}
      <div
        className="gridweek"
        style={{ gridTemplateColumns: "60px repeat(" + cols + ",minmax(0,1fr))" }}
      >
        <div className="hours">
          <div className="weekday">Time</div>
          {Array.from({ length: end - start }, (_, i) => (
            <div key={i}>{clock((i + start) * 60)}</div>
          ))}
        </div>
        {weekdays.slice(0, cols).map((day) => (
          <div key={day}>
            <div className="weekday">{day}</div>
            <div className="lines">
              {layout(timed.filter((m) => dayName(m) === day)).map(({ m, lane, count }) => {
                const conflict = timed
                  .filter(
                    (other) =>
                      other !== m &&
                      !(
                        other.course === m.course &&
                        other.component === m.component &&
                        (m.preview || other.preview)
                      ) &&
                      overlap(m, other),
                  )
                  .map((other) => {
                    const kind = m.preview || other.preview ? "Preview conflict" : "Conflict";
                    const from = clock(Math.max(m.a!, other.a!));
                    const to = clock(Math.min(m.b!, other.b!));
                    return `${kind} with ${other.label}, ${day} ${from} to ${to}`;
                  })
                  .join("\n");
                return (
                  <CalendarEvent
                    key={JSON.stringify([
                      m.course,
                      m.section,
                      m.a,
                      m.b,
                      m.start,
                      m.end,
                      m.room,
                      m.faculty,
                    ])}
                    meeting={m}
                    lane={lane}
                    count={count}
                    start={start}
                    conflict={conflict}
                    open={open}
                    print={!!title}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {items
        .filter((m) => !timed.includes(m))
        .map((m, i) => (
          <Alert key={i} role="note">
            <AlertDescription>
              <span>
                {m.label}/ {instructorLabel(m.faculty)}:{" "}
                {m.online || m.day ? meetingTime(m) : "Day unknown, " + meetingTime(m)}
              </span>
            </AlertDescription>
          </Alert>
        ))}
    </section>
  );
}
