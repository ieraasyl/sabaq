import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PlanChange } from "@/hooks/use-seen-sections";

export function PlanChanges({
  changes,
  open,
  dismiss,
}: {
  changes: Array<PlanChange>;
  open: (course: string, section: string) => void;
  dismiss: () => void;
}) {
  return (
    <section aria-label="Plan changes" className="shrink-0 border-b px-4 py-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <strong role="status" className="font-medium">
          {changes.length === 1 ? "1 class" : changes.length + " classes"} in your plan changed
        </strong>
        <Button size="icon-sm" variant="ghost" aria-label="Dismiss changes" onClick={dismiss}>
          <X />
        </Button>
      </div>
      <ul className="flex max-h-[min(10rem,25dvh)] flex-col gap-2 overflow-y-auto">
        {changes.map(({ courseId, section, label, status, overlaps, diff }) => (
          <li key={label} className="flex flex-wrap items-baseline gap-x-2">
            {status === "removed" ? (
              <>
                <strong className="font-medium">{label}</strong>
                <span className="text-(--conflict)">No longer offered.</span>
              </>
            ) : (
              <Button
                variant="link"
                className="h-auto p-0 text-foreground underline"
                onClick={() => open(courseId, section.id)}
              >
                {label}
              </Button>
            )}
            {status === "returned" && <span>Offered again.</span>}
            {overlaps.length > 0 && (
              <span className="text-(--conflict)">Now overlaps {overlaps.join(", ")}.</span>
            )}
            {diff.map(({ kind, label: facet, from, to }) => (
              <span key={kind} className={kind === "time" ? undefined : "text-muted-foreground"}>
                {facet}: was {from}, now {to}.
              </span>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}
