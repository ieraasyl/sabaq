import { cva } from "class-variance-authority";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { croppedHours, days, layout, overlap } from "@sabaq/shared";
import type { Slot, Meeting } from "@sabaq/shared";
import {
  eventStyle,
  clock,
  enrollment,
  dayName,
  weekdays,
  roomLabel,
  instructorLabel,
  meetingTime,
} from "@/lib/format";
import { ArrowLeftRight } from "lucide-react";
import { EventBody, Seats } from "./calendar/event-body";
import { useSectionSwitch, Targets } from "./calendar/section-switch";
import type { Switcher } from "./calendar/section-switch";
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
  changed,
  dragged,
  open,
  controls,
}: {
  changed: boolean;
  dragged: boolean;
  controls?: ReturnType<ReturnType<typeof useSectionSwitch>["controls"]>;
  meeting: Slot;
  lane: number;
  count: number;
  start: number;
  conflict: string;
  open?: (meeting: Slot) => void;
}) {
  return (
    <>
      <Button
        onPointerDown={controls?.press}
        title={controls ? "Drag to change section" : undefined}
        variant="ghost"
        type="button"
        className={eventVariants({
          state: m.preview ? "preview" : "selected",
          conflict: Boolean(conflict),
        })}
        data-dragged={dragged || undefined}
        data-changed={changed || undefined}
        aria-description={
          [changed && "Changed since you last checked", conflict].filter(Boolean).join("\n") ||
          undefined
        }
        onClick={() => open?.(m)}
        style={{
          top: "calc(var(--hour) * " + (m.a! / 60 - start) + ")",
          height: "calc(var(--hour) * " + (m.b! - m.a!) / 60 + " - 2px)",
          left: (100 * lane) / count + "%",
          width: 100 / count + "%",
          ...eventStyle(m),
        }}
      >
        <EventBody
          label={m.label}
          seats={<Seats>{enrollment(m)}</Seats>}
          instructor={instructorLabel(m.faculty)}
          place={meetingTime(m) + " / " + roomLabel(m.room)}
          conflict={Boolean(conflict)}
        />
      </Button>
      {controls && (
        <Button
          variant="ghost"
          size="icon-xs"
          className="change-section"
          data-course={m.course}
          data-section={m.section}
          aria-label={"Change section for " + m.label}
          title="Change section"
          style={{
            top: "calc(var(--hour) * " + (m.a! / 60 - start) + " + 2px)",
            right: "calc(" + (100 * (count - lane - 1)) / count + "% + 2px)",
            ...eventStyle(m),
          }}
          onClick={controls.pick}
          onPointerDown={controls.press}
        >
          <ArrowLeftRight />
        </Button>
      )}
    </>
  );
}

export function Week({
  items,
  crop = false,
  bounds,
  title,
  open,
  switcher,
  changed,
}: {
  changed?: Set<string>;
  switcher?: Switcher;
  items: Array<Slot>;
  crop?: boolean;
  bounds?: ReturnType<typeof gridBounds>;
  title?: string;
  open?: (m: Slot) => void;
}) {
  const { controls, grid, drag, dialog } = useSectionSwitch(switcher);
  const timed = items.filter((m) => m.day && m.a !== null && m.b !== null);
  const reachable: Array<Slot> = drag
    ? [
        ...timed,
        ...drag.choices.flatMap(({ section }) =>
          section.meetings.map((m) => ({ ...drag.source, ...m })),
        ),
      ]
    : timed;
  const full = bounds ?? gridBounds(reachable);
  const { cols } = full;
  const fitted = crop ? croppedHours(reachable) : null;
  const { start, end } = fitted ?? full;
  return (
    <section
      className={title ? "paper" : "week"}
      style={
        fitted && !title ? ({ "--visible-hours": end - start } as React.CSSProperties) : undefined
      }
    >
      {dialog}
      {title && <strong className="weekTitle">{title}</strong>}
      <div
        ref={grid}
        data-switching={!!drag}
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
                    controls={controls(m)}
                    dragged={
                      !m.preview &&
                      drag?.source.course === m.course &&
                      drag.source.section === m.section
                    }
                    meeting={m}
                    lane={lane}
                    count={count}
                    start={start}
                    conflict={conflict}
                    changed={!m.preview && !!changed?.has(m.course + "/" + m.section)}
                    open={open}
                  />
                );
              })}
              {drag && <Targets drag={drag} day={day} start={start} />}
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
                {m.label} ({enrollment(m)} enrolled / seats) / {instructorLabel(m.faculty)}:{" "}
                {m.online || m.day ? meetingTime(m) : "Day unknown, " + meetingTime(m)}
              </span>
            </AlertDescription>
          </Alert>
        ))}
    </section>
  );
}
