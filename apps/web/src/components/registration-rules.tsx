import { Alert, AlertDescription } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { useQuery } from "@tanstack/react-query";
import { ruleLabel } from "@/lib/format";
import { rulesQuery } from "@/lib/queries";
import type { Rule } from "@sabaq/shared";

export default function RegistrationRules({
  term,
  id,
  provided,
}: {
  term: string;
  id: string;
  provided?: Array<Rule>;
}) {
  const query = useQuery({ ...rulesQuery(term, id), enabled: !provided });
  const rules = provided ?? query.data;
  if (!rules) {
    return query.isError ? (
      <Alert variant="destructive">
        <AlertDescription>Rules unavailable. See the NU requirements PDF.</AlertDescription>
      </Alert>
    ) : (
      <Spinner aria-label="Loading rules" />
    );
  }
  if (rules.length !== 1) {
    return (
      <Alert>
        <AlertDescription>
          Unresolved reference. See the NU requirements PDF for {term}, {id}{" "}
          {rules.map((r) => r.page).join(", ")}
        </AlertDescription>
      </Alert>
    );
  }
  const r = rules[0];
  const entries = r.fields.flatMap((value, index) =>
    value.trim()
      ? [
          {
            label:
              index >= 3 && value.startsWith("Instructor's Permission Required")
                ? "Permission required"
                : ruleLabel(index),
            value,
          },
        ]
      : [],
  );
  if (r.fields.length === 7 && r.fields.slice(3).every((value) => !value.trim())) {
    entries.push({ label: "Priority", value: "Open to all (blank priorities)" });
  }
  return entries.length ? (
    <>
      <p className="text-xs text-muted-foreground">NU requirements report, page {r.page}</p>
      <dl className="divide-y">
        {entries.map(({ label, value }) => (
          <div
            key={label}
            className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[9rem_1fr] sm:gap-4"
          >
            <dt className="font-medium">{label}</dt>
            <dd className="whitespace-pre-line">
              {value}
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
    </>
  ) : (
    <p>No requirements or priorities listed in the source.</p>
  );
}
