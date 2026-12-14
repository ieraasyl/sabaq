import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { conflictsFor } from "@sabaq/shared";
import type { Course, Section, Slot } from "@sabaq/shared";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Separator } from "@/components/ui/separator";
import { instructorLabel, grouped, componentLabels } from "@/lib/format";

function SectionScroller({ children }: { children: React.ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(false);
  const [right, setRight] = useState(false);

  useLayoutEffect(() => {
    const row = viewport.current!;
    function update() {
      setLeft(row.scrollLeft > 1);
      setRight(row.scrollWidth - row.clientWidth - row.scrollLeft > 1);
    }
    update();
    const observer = new ResizeObserver(update);
    observer.observe(row);
    observer.observe(content.current!);
    row.addEventListener("scroll", update);
    return () => {
      observer.disconnect();
      row.removeEventListener("scroll", update);
    };
  }, []);

  function scroll(direction: number) {
    const row = viewport.current!;
    row.scrollBy({ left: direction * Math.max(48, row.clientWidth - 96) });
  }

  return (
    <div className="relative min-w-0 flex-1">
      <div
        ref={viewport}
        className="scroll-px-12 scrollbar-none overflow-x-auto motion-safe:scroll-smooth"
      >
        <div ref={content} className="flex w-max items-center gap-3 py-2">
          {children}
        </div>
      </div>
      {left && (
        <div className="section-edge left-0 bg-linear-to-r">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Scroll sections left"
            onClick={() => scroll(-1)}
          >
            <ChevronLeft />
          </Button>
        </div>
      )}
      {right && (
        <div className="section-edge right-0 justify-end bg-linear-to-l">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Scroll sections right"
            onClick={() => scroll(1)}
          >
            <ChevronRight />
          </Button>
        </div>
      )}
    </div>
  );
}

export function Sections({
  course,
  ids,
  selected,
  readonly,
  show,
  pick,
  details,
}: {
  details: React.ReactNode;
  course: Course;
  ids: Array<string>;
  selected: Array<Slot>;
  readonly: boolean;
  show: (key: string) => void;
  pick: (s: Section) => void;
}) {
  return (
    <>
      <div
        className="flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap"
        role="group"
        aria-label={course.code + " sections"}
      >
        <span className="max-w-[35%] truncate text-sm font-semibold" title={course.code}>
          {course.code}
        </span>
        <SectionScroller>
          {[...new Set(course.sections.map((s) => s.component))].map((group) => {
            const options = course.sections
              .filter((s) => s.component === group)
              .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
            return (
              <div key={group} className="flex shrink-0 items-center gap-2">
                <Separator orientation="vertical" className="mr-1 h-4 data-vertical:self-center" />
                <span className="text-sm text-muted-foreground">
                  {componentLabels.get(group) ?? group}
                </span>
                <ToggleGroup
                  variant="outline"
                  size="sm"
                  spacing={0}
                  aria-label={course.code + " " + (componentLabels.get(group) ?? group)}
                  disabled={readonly}
                  value={options.filter((s) => ids.includes(s.id)).map((s) => s.id)}
                >
                  {options.map((s) => {
                    const key = course.id + "/" + s.id;
                    const clashes = [
                      ...new Set(conflictsFor(course, s, selected).map((m) => m.label)),
                    ];
                    const description = [
                      ...grouped(s).map(({ m, time }) => time + " / " + instructorLabel(m.faculty)),
                      ...(clashes.length ? ["Conflicts with " + clashes.join(", ")] : []),
                    ].join("\n");
                    return (
                      <ToggleGroupItem
                        key={key}
                        id={key}
                        value={s.id}
                        className="section-option"
                        data-conflict={clashes.length ? "" : undefined}
                        aria-label={s.id}
                        aria-description={description}
                        title={clashes.length ? "Conflicts with " + clashes.join(", ") : undefined}
                        onMouseEnter={() => show(key)}
                        onMouseLeave={() => show("")}
                        onFocus={() => show(key)}
                        onBlur={() => show("")}
                        onPressedChange={() => pick(s)}
                      >
                        <strong>{s.id}</strong>
                      </ToggleGroupItem>
                    );
                  })}
                </ToggleGroup>
              </div>
            );
          })}
        </SectionScroller>
      </div>
      {details}
    </>
  );
}
