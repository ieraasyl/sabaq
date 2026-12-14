import { Alert, AlertDescription } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { useQuery } from "@tanstack/react-query";
import { rulesQuery } from "@/lib/queries";
const requirements = ["Prerequisites", "Corequisites", "Antirequisites"];

export default function RegistrationRules({ term, id }: { term: string; id: string }) {
  const rules = useQuery(rulesQuery(term, id));
  if (!rules.data) {
    return rules.isError ? (
      <Alert variant="destructive">
        <AlertDescription>Rules unavailable. See the NU requirements PDF.</AlertDescription>
      </Alert>
    ) : (
      <Spinner aria-label="Loading rules" />
    );
  }
  if (rules.data.length !== 1) {
    return (
      <Alert>
        <AlertDescription>
          Unresolved reference. See the NU requirements PDF for {term}, {id}{" "}
          {rules.data.map((r) => r.page).join(", ")}
        </AlertDescription>
      </Alert>
    );
  }
  const r = rules.data[0];
  const entries = r.fields.flatMap((value, index) =>
    value.trim() ? [{ label: requirements[index] ?? "Priority " + (index - 2), value }] : [],
  );
  return entries.length ? (
    <dl className="divide-y">
      {entries.map(({ label, value }) => (
        <div
          key={label}
          className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[9rem_1fr] sm:gap-4"
        >
          <dt className="font-medium">{label}</dt>
          <dd className="whitespace-pre-line">{value}</dd>
        </div>
      ))}
    </dl>
  ) : (
    <p>No requirements or priorities listed in the source.</p>
  );
}
