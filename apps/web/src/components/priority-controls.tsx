import { useState } from "react";
import { ListFilter, X } from "lucide-react";
import { schools } from "@sabaq/shared/priorities";
import type { PriorityLabel, Profile } from "@sabaq/shared/priorities";
import type { Priorities } from "@/hooks/use-priorities";
import { Button } from "./ui/button";
import { Field, FieldGroup, FieldLabel, FieldSet, FieldLegend } from "./ui/field";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./ui/dialog";

function Choice({
  label,
  value,
  options,
  change,
}: {
  label: string;
  value: string;
  options: Array<string>;
  change: (value: string) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={label.replaceAll(" ", "-")}>{label}</FieldLabel>
      <select
        className="h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-sm"
        id={label.replaceAll(" ", "-")}
        required
        value={value}
        onChange={(e) => change(e.target.value)}
      >
        <option value="" disabled>
          Choose...
        </option>
        {options.map((item) => (
          <option key={item}>{item}</option>
        ))}
      </select>
    </Field>
  );
}

function ProfileForm({ profile, save }: { profile: Profile | null; save: Priorities["save"] }) {
  const [school, setSchool] = useState(profile?.school ?? "");
  const [program, setProgram] = useState(profile?.program ?? "");
  const [year, setYear] = useState(profile ? String(profile.year) : "");
  const [pending, setPending] = useState(
    !profile || profile.pending === null ? "Not sure" : profile.pending ? "Yes" : "No",
  );
  return (
    <>
      <DialogHeader>
        <DialogTitle>My registration priorities</DialogTitle>
        <DialogDescription>
          Use your current school and primary program, even if you enrolled before restructuring.
          Use the year of study and pending graduation status shown in my.nu. For degree students
          only. Saved only in this browser. Priority does not guarantee eligibility or a seat.
        </DialogDescription>
      </DialogHeader>
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          save({
            school,
            program,
            year: Number(year),
            pending: pending === "Not sure" ? null : pending === "Yes",
          });
        }}
      >
        <FieldGroup className="gap-4">
          <Choice
            label="School"
            value={school}
            options={Object.keys(schools)}
            change={(s) => {
              setSchool(s);
              setProgram("");
            }}
          />
          <Choice
            label="Primary program"
            value={program}
            options={schools[school] ?? []}
            change={setProgram}
          />
          <Choice
            label="Year of study"
            value={year}
            options={["1", "2", "3", "4", "5", "6", "7"]}
            change={setYear}
          />
          <Choice
            label="Pending graduation"
            value={pending}
            options={["Not sure", "Yes", "No"]}
            change={setPending}
          />
        </FieldGroup>
        <DialogFooter>
          {profile && (
            <Button type="button" variant="outline" onClick={() => save(null)}>
              Remove details
            </Button>
          )}
          <Button type="submit">{profile ? "Save details" : "Show priorities"}</Button>
        </DialogFooter>
      </form>
    </>
  );
}

const labels: Array<PriorityLabel> = [
  "P1",
  "P2",
  "P3",
  "P4",
  "Permission required",
  "No matching group",
  "Open to all",
  "Needs review",
];
export function PriorityControls({
  priorities,
  selected,
  apply,
}: {
  priorities: Priorities;
  selected: Array<string>;
  apply: (labels: Array<string>) => void;
}) {
  const [mode, setMode] = useState<"profile" | "filter" | null>(null);
  const [draft, setDraft] = useState<Array<string>>([]);
  const { profile, results } = priorities;
  const counts = new Map<string, number>();
  for (const { label } of results.values()) {
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const summary = selected.length ? selected.join(", ") : "Registration priority";
  const available = labels.filter((label) => counts.has(label) || draft.includes(label));
  return (
    <div className="mb-2 flex items-center gap-1">
      <Button
        size="sm"
        className="min-w-0"
        title={summary}
        variant={selected.length ? "secondary" : "ghost"}
        onClick={() => {
          setDraft(selected);
          setMode(profile ? "filter" : "profile");
        }}
      >
        <ListFilter data-icon="inline-start" />
        <span className="truncate">{summary}</span>
      </Button>
      {selected.length > 0 && (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Clear priority filter"
          onClick={() => apply([])}
        >
          <X />
        </Button>
      )}
      {profile && (
        <Button size="sm" className="ml-auto" variant="ghost" onClick={() => setMode("profile")}>
          My details
        </Button>
      )}
      <Dialog
        open={!!mode}
        onOpenChange={(open) => {
          if (!open) {
            setMode(null);
          }
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          {mode === "profile" ? (
            <ProfileForm
              profile={profile}
              save={(value) => {
                if (
                  !value ||
                  value.school !== profile?.school ||
                  value.program !== profile.program ||
                  value.pending !== profile.pending ||
                  value.year !== profile.year
                ) {
                  priorities.save(value);
                  apply([]);
                  setDraft([]);
                }
                setMode(value && !profile ? "filter" : null);
              }}
            />
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Filter by priority</DialogTitle>
                <DialogDescription>
                  {profile?.program}, {profile?.school}, year {profile?.year}. Select any matching
                  category. Check course details for the published rules.
                </DialogDescription>
              </DialogHeader>
              <FieldSet className="gap-1">
                <FieldLegend className="sr-only">Registration priority</FieldLegend>
                {available.map((label) => (
                  <FieldLabel
                    key={label}
                    className="flex min-h-9 w-full cursor-pointer items-center gap-3"
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={draft.includes(label)}
                      onChange={(e) =>
                        setDraft(
                          e.target.checked ? [...draft, label] : draft.filter((x) => x !== label),
                        )
                      }
                    />
                    {/^P\d$/.test(label) ? "Priority " + label.slice(1) : label}
                    <span className="ml-auto text-muted-foreground">{counts.get(label) ?? 0}</span>
                  </FieldLabel>
                ))}
              </FieldSet>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => {
                    apply([]);
                    setMode(null);
                  }}
                >
                  All courses
                </Button>
                <Button
                  onClick={() => {
                    apply(draft);
                    setMode(null);
                  }}
                >
                  Apply filter
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
