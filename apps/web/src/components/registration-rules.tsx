import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { useQuery } from "@tanstack/react-query";
import { ruleLabel } from "@/lib/format";
import { rulesQuery } from "@/lib/queries";
import type { Rule } from "@sabaq/shared";
import type { PriorityMatch } from "@sabaq/shared/priorities";

function highlightGroups(value: string, groups: Array<string>) {
  return value.split(/(,\s*)/).map((part, index) =>
    groups.includes(part.trim().replaceAll(/\s+/g, " ")) ? (
      <strong key={index} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    ),
  );
}

export default function RegistrationRules({
  term,
  id,
  provided,
  priority,
}: {
  term: string;
  id: string;
  provided?: Array<Rule>;
  priority?: PriorityMatch;
}) {
  const query = useQuery({ ...rulesQuery(term, id), enabled: !provided });
  const rules = provided ?? query.data;
  if (!rules && !query.isError) {
    return <Spinner aria-label="Loading rules" />;
  }
  if (rules?.length !== 1) {
    return (
      <Alert variant={rules ? "default" : "destructive"}>
        <AlertDescription>
          Registration rules unavailable. Check with the NU Registrar.
        </AlertDescription>
      </Alert>
    );
  }
  const r = rules[0];
  const entries: Array<{ label: string; value: string; mine?: boolean }> = [];
  if (priority?.label === "Needs review" || priority?.label === "No matching group") {
    entries.push({ label: priority.label, value: priority.explanation });
  }
  for (const [index, value] of r.fields.entries()) {
    if (!value.trim()) {
      continue;
    }
    const label =
      index >= 3 && value.startsWith("Instructor's Permission Required")
        ? "Permission required"
        : ruleLabel(index);
    entries.push({ label, value, mine: index >= 3 && priority?.label === `P${index - 2}` });
  }
  if (r.fields.length === 7 && r.fields.slice(3).every((value) => !value.trim())) {
    entries.push({ label: "Priority", value: "Open to all (blank priorities)" });
  }
  return entries.length ? (
    <dl className="divide-y">
      {entries.map(({ label, value, mine }) => (
        <div
          key={label}
          className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[9rem_1fr] sm:gap-4"
        >
          <dt className="flex items-center gap-2 self-start font-medium">
            {label}
            {mine && (
              <Badge variant="secondary" title={priority?.explanation}>
                You
              </Badge>
            )}
          </dt>
          <dd className="whitespace-pre-line">
            {mine && priority?.matchedGroups
              ? highlightGroups(value, priority.matchedGroups)
              : value}
            {label === "Priority" && (
              <>
                {" "}
                <a
                  className="underline"
                  href="https://aao.nu.edu.kz/faq"
                  target="_blank"
                  rel="noreferrer"
                >
                  NU advising FAQ
                </a>
              </>
            )}
          </dd>
        </div>
      ))}
    </dl>
  ) : (
    <p>No requirements or priorities listed.</p>
  );
}
