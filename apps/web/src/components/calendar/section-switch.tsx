import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { bindDrag, bindDragPreview, createAutoScroll, dragThreshold } from "@ui-sdk/core";
import { conflictsFor, layout, slots } from "@sabaq/shared";
import type { Course, Meeting, Plan, Section, Slot } from "@sabaq/shared";
import {
  grouped,
  enrollment,
  instructorLabel,
  roomLabel,
  eventStyle,
  dayName,
  meetingTime,
} from "@/lib/format";
import { EventBody, Seats } from "./event-body";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
} from "@/components/ui/dialog";

export type Switcher = {
  plan: Plan;
  catalog: Array<Course>;
  replace: (course: Course, section: Section) => void;
};

function optionsFor(source: Slot, switcher: Switcher) {
  const course = switcher.catalog.find((c) => c.id === source.course)!;
  const selected = slots(switcher.plan, switcher.catalog);
  const choices = course.sections
    .filter((s) => s.component === source.component && s.id !== source.section)
    .map((section) => ({
      section,
      conflicts: [...new Set(conflictsFor(course, section, selected).map((m) => m.label))],
    }));
  return { course, source, choices };
}

type Options = ReturnType<typeof optionsFor>;

function elementsAt(grid: HTMLElement | null, x: number, y: number) {
  return document.elementsFromPoint(x, y).filter((el) => grid?.contains(el));
}

function middle(el: HTMLElement) {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
}

const animated = () => matchMedia("(prefers-reduced-motion: no-preference)").matches;

/** Glides a card from where the held copy was let go into its own place. */
function land(card: HTMLElement | undefined, from: ReturnType<typeof middle>) {
  if (!card?.isConnected || !animated()) {
    return;
  }
  const to = middle(card);
  card.animate(
    {
      translate: [`${from.x - to.x}px ${from.y - to.y}px`, "0px 0px"],
      rotate: ["2deg", "0deg"],
      scale: [1.08, 1],
      filter: [
        "drop-shadow(0 18px 22px rgb(0 0 0 / 28%))",
        "drop-shadow(0 2px 4px rgb(0 0 0 / 25%))",
      ],
      zIndex: [5, 5],
    },
    { duration: 320, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
  );
}

export function useSectionSwitch(switcher?: Switcher) {
  const [picker, setPicker] = useState<Options | null>(null);
  const [picking, setPicking] = useState(false);
  const [drag, setDrag] = useState<(Options & { hovered: Array<string> }) | null>(null);
  const stop = useRef<(() => void) | undefined>(undefined);
  const replaced = useRef<(() => HTMLElement | undefined) | undefined>(undefined);
  const opener = useRef<HTMLElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(switcher);
  if (seen?.plan !== switcher?.plan || seen?.catalog !== switcher?.catalog) {
    setSeen(switcher);
    setDrag(null);
    setPicking(false);
  }
  useEffect(() => () => stop.current?.(), [switcher?.plan, switcher?.catalog]);

  function changeButtons(course: Course, section: Section) {
    return Array.from(grid.current?.querySelectorAll<HTMLElement>(".change-section") ?? []).filter(
      (el) => el.dataset.course === course.id && el.dataset.section === section.id,
    );
  }

  function pick(options: Options, from: HTMLElement) {
    opener.current = from;
    setPicker(options);
    setPicking(true);
  }

  function controls(source: Slot) {
    if (
      !switcher ||
      source.preview ||
      !switcher.catalog
        .find((c) => c.id === source.course)
        ?.sections.some((s) => s.component === source.component && s.id !== source.section)
    ) {
      return;
    }
    const current = switcher;
    return {
      pick: (event: React.MouseEvent<HTMLElement>) =>
        pick(optionsFor(source, current), event.currentTarget),
      press: (event: React.PointerEvent<HTMLElement>) => {
        if (event.button !== 0 || event.pointerType === "touch") {
          return;
        }
        const pressed = event.currentTarget;
        const card = pressed.matches(".event")
          ? pressed
          : (pressed.previousElementSibling as HTMLElement);
        const origin = { x: event.clientX, y: event.clientY };
        let held: ReturnType<typeof bindDragPreview> | undefined;
        let contents: Array<Node> = [];
        let over: Element | undefined;
        const options = optionsFor(source, current);
        function at(elements: Array<Element>) {
          const targets = elements.filter((el) => el.hasAttribute("data-sections"));
          return options.choices.filter(({ section }) =>
            targets.some((el) =>
              (JSON.parse(el.getAttribute("data-sections")!) as Array<string>).includes(section.id),
            ),
          );
        }
        stop.current?.();
        let pointer = origin;
        function highlight() {
          const { x, y } = pointer;
          const elements = elementsAt(grid.current, x, y);
          const hovered = at(elements).map((c) => c.section.id);
          const target = elements.find((el) => el.hasAttribute("data-sections"));
          if (target !== over) {
            over = target;
            // The held card covers the target, so it shows what the target says.
            held?.el.replaceChildren(
              ...(target ? Array.from(target.childNodes, (n) => n.cloneNode(true)) : contents),
            );
            if (held && animated()) {
              for (const line of held.el.children) {
                line.animate(
                  { opacity: [0, 1], translate: ["0 4px", "0 0"] },
                  { duration: 180, easing: "ease-out" },
                );
              }
            }
          }
          setDrag((prev) =>
            prev &&
            (prev.hovered.length !== hovered.length ||
              hovered.some((id, i) => id !== prev.hovered[i]))
              ? { ...prev, hovered }
              : prev,
          );
        }
        const scroll = createAutoScroll({ onScroll: highlight });
        const release = bindDrag(pressed, event.nativeEvent, {
          threshold: dragThreshold,
          cancelOnEscape: true,
          onStart() {
            held = bindDragPreview(card, origin);
            // Grow from the point that was grabbed, so it stays under the pointer.
            const { left, top } = card.getBoundingClientRect();
            held.el.style.transformOrigin = `${origin.x - left}px ${origin.y - top}px`;
            contents = [...held.el.childNodes];
            flushSync(() => setDrag({ ...options, hovered: [] }));
          },
          onMove({ x, y }) {
            pointer = { x, y };
            held?.move(x, y);
            scroll.update(x, y);
            highlight();
          },
          onEnd(e, cancelled) {
            scroll.stop();
            const elements = cancelled ? [] : elementsAt(grid.current, e.clientX, e.clientY);
            const choices = at(elements);
            const from = held && middle(held.el);
            held?.remove();
            flushSync(() => setDrag(null));
            if (!from) {
              return;
            }
            if (!choices.length) {
              land(card, from);
              return;
            }
            // Releasing over the current meeting may be a change of mind, so ask first.
            if (choices.length > 1 || elements.some((el) => el.hasAttribute("data-origin"))) {
              land(card, from);
              pick({ ...options, choices }, pressed);
              return;
            }
            const [{ section }] = choices;
            flushSync(() => current.replace(options.course, section));
            const buttons = changeButtons(options.course, section);
            if (document.activeElement === document.body) {
              buttons[0]?.focus({ preventScroll: true });
            }
            const distance = (el: HTMLElement) => {
              const { x, y } = middle(el);
              return Math.hypot(x - e.clientX, y - e.clientY);
            };
            const [nearest] = buttons
              .map((el) => el.previousElementSibling as HTMLElement)
              .sort((a, b) => distance(a) - distance(b));
            land(nearest, from);
          },
        });
        stop.current = () => {
          release();
          scroll.stop();
          held?.remove();
        };
      },
    };
  }
  return {
    controls,
    grid,
    drag,
    dialog: picker && switcher && (
      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent
          finalFocus={() =>
            opener.current?.isConnected ? opener.current : (replaced.current?.() ?? null)
          }
        >
          <DialogHeader>
            <DialogTitle>Change section</DialogTitle>
            <DialogDescription>
              Replace {picker.source.label} and all its meetings.
            </DialogDescription>
          </DialogHeader>
          <div className="flex max-h-[60dvh] flex-col gap-2 overflow-auto p-1">
            {picker.choices.map(({ section, conflicts }) => (
              <Button
                key={section.id}
                variant="outline"
                className="h-auto flex-col items-start gap-1 py-3 text-left whitespace-normal"
                onClick={() => {
                  setPicking(false);
                  replaced.current = () => changeButtons(picker.course, section)[0];
                  switcher.replace(picker.course, section);
                }}
              >
                <strong>{section.id}</strong>
                {grouped(section).map(({ m, time }, i) => (
                  <span key={i}>
                    {m.online ? meetingTime(m) : time} / {instructorLabel(m.faculty)} /{" "}
                    {roomLabel(m.room)} / {enrollment(m)}
                  </span>
                ))}
                {conflicts.length > 0 && (
                  <span className="text-(--conflict)">Conflicts with {conflicts.join(", ")}</span>
                )}
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    ),
  };
}

type Group = Array<{ id: string; conflict: boolean; meeting: Meeting }>;

/** A target reads like the class it would become, or sums up the sections sharing its time. */
function TargetBody({ code, group }: { code: string; group: Group }) {
  const [{ meeting }] = group;
  const instructors = new Set(group.map((g) => instructorLabel(g.meeting.faculty)));
  const rooms = new Set(group.map((g) => roomLabel(g.meeting.room)));
  return (
    <EventBody
      label={code + " " + group.map(({ id }) => id).join(", ")}
      seats={group.length === 1 ? <Seats>{enrollment(meeting)}</Seats> : group.length + " sections"}
      instructor={[...instructors].join(", ")}
      place={
        meetingTime(meeting) + " / " + (rooms.size === 1 ? [...rooms][0] : rooms.size + " rooms")
      }
      conflict={group.every(({ conflict }) => conflict)}
    />
  );
}

export function Targets({
  drag,
  day,
  start,
}: {
  drag: NonNullable<ReturnType<typeof useSectionSwitch>["drag"]>;
  day: string;
  start: number;
}) {
  const groups = new Map<string, Group>();
  const times: Array<Slot> = [];
  for (const { section, conflicts } of drag.choices) {
    for (const m of section.meetings) {
      if (dayName(m) !== day || m.a === null || m.b === null) {
        continue;
      }
      const key = m.a + "/" + m.b;
      let group = groups.get(key);
      if (!group) {
        group = [];
        groups.set(key, group);
        times.push({ ...drag.source, ...m });
      }
      if (!group.some(({ id }) => id === section.id)) {
        group.push({ id: section.id, conflict: conflicts.length > 0, meeting: m });
      }
    }
  }
  const position = (a: number, b: number) => ({
    top: "calc(var(--hour) * " + (a / 60 - start) + ")",
    height: "calc(var(--hour) * " + (b - a) / 60 + " - 2px)",
  });
  const origins = drag.course.sections
    .find((s) => s.id === drag.source.section)!
    .meetings.filter((m) => dayName(m) === day && m.a !== null && m.b !== null);
  return (
    <>
      {origins.map((m) => (
        <div
          key={JSON.stringify(m)}
          aria-hidden="true"
          data-origin=""
          className="section-origin"
          style={position(m.a!, m.b!)}
        />
      ))}
      {layout(times).map(({ m, lane, count }) => {
        const key = m.a + "/" + m.b;
        const group = groups.get(key)!;
        return (
          <div
            key={key}
            aria-hidden="true"
            data-sections={JSON.stringify(group.map(({ id }) => id))}
            data-active={group.some(({ id }) => drag.hovered.includes(id))}
            data-conflict={group.every(({ conflict }) => conflict)}
            className="section-target"
            style={{
              ...eventStyle(drag.source),
              ...position(m.a!, m.b!),
              left: (100 * lane) / count + "%",
              width: 100 / count + "%",
            }}
          >
            <TargetBody code={drag.source.code} group={group} />
          </div>
        );
      })}
    </>
  );
}
