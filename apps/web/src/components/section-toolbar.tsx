import { useState } from "react";
import { Star } from "lucide-react";
import { conflictsFor } from "@sabaq/shared";
import type { Course, Section, Slot } from "@sabaq/shared";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Toggle } from "@/components/ui/toggle";
import { Separator } from "@/components/ui/separator";
import { instructorLabel, grouped, componentLabels } from "@/lib/format";

export function Sections({
  course,
  ids,
  backups,
  selected,
  readonly,
  show,
  pick,
  details,
  bookmark,
}: {
  details: React.ReactNode;
  course: Course;
  ids: Array<string>;
  backups: Array<string>;
  selected: Array<Slot>;
  readonly: boolean;
  show: (key: string) => void;
  pick: (s: Section) => void;
  bookmark: (id: string) => void;
}) {
  const [saving, setSaving] = useState(false);
  return (
    <div className="@container flex h-14 shrink-0 items-center gap-2 overflow-x-auto border-b px-4">
      <div
        className="flex min-w-0 flex-1 items-center gap-3 overflow-x-auto py-2 whitespace-nowrap"
        role="group"
        aria-label={course.code + " sections"}
      >
        <span className="shrink-0 text-sm font-semibold">{course.code}</span>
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
                multiple={saving}
                value={options
                  .filter((s) => (saving ? backups : ids).includes(s.id))
                  .map((s) => s.id)}
              >
                {options.map((s) => {
                  const key = course.id + "/" + s.id;
                  const clashes = [
                    ...new Set(conflictsFor(course, s, selected).map((m) => m.label)),
                  ];
                  const description = [
                    ...grouped(s).map(({ m, time }) => time + " / " + instructorLabel(m.faculty)),
                    ...(clashes.length ? ["Conflicts with " + clashes.join(", ")] : []),
                    ...(backups.includes(s.id) ? ["Backup"] : []),
                  ].join("\n");
                  return (
                    <ToggleGroupItem
                      className="relative"
                      key={key}
                      id={key}
                      value={s.id}
                      aria-label={s.id}
                      aria-description={description}
                      title={clashes.length ? "Conflicts with " + clashes.join(", ") : undefined}
                      onMouseEnter={() => show(key)}
                      onMouseLeave={() => show("")}
                      onFocus={() => show(key)}
                      onBlur={() => show("")}
                      onPressedChange={() => (saving ? bookmark(s.id) : pick(s))}
                    >
                      <strong>{s.id}</strong>
                      <Star
                        aria-hidden="true"
                        data-saved={backups.includes(s.id)}
                        className="bookmark-star pointer-events-none absolute -top-1 left-0 size-3 data-[saved=false]:opacity-0"
                        fill="currentColor"
                      />
                      {!!clashes.length && (
                        <span className="absolute -top-1 right-0 text-xs font-bold text-destructive">
                          !
                        </span>
                      )}
                    </ToggleGroupItem>
                  );
                })}
              </ToggleGroup>
            </div>
          );
        })}
      </div>
      {details}
      {!readonly && (
        <Toggle
          size="sm"
          className="w-32 shrink-0 @max-lg:w-8 @max-lg:px-0"
          title={saving ? "Done editing" : "Edit backups"}
          variant="outline"
          pressed={saving}
          onPressedChange={setSaving}
        >
          <Star />
          <span className="@max-lg:sr-only">{saving ? "Done editing" : "Edit backups"}</span>
        </Toggle>
      )}
    </div>
  );
}
