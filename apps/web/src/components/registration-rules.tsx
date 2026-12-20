import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ruleLabel } from "@/lib/format";
import { Button } from "@/components/ui/button";
import type { CatalogEntry, Directory } from "@/lib/course-directory";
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

type Navigation = { directory: Directory; visit: (id: string) => void };

function CourseLink({ id, code, visit }: { id: string; code: string; visit: Navigation["visit"] }) {
  return (
    <Button
      variant="link"
      size="sm"
      className="h-auto p-0 align-baseline whitespace-normal underline"
      onClick={() => visit(id)}
    >
      {code}
    </Button>
  );
}

function linkCourses(value: string, source: string, { directory, visit }: Navigation) {
  const parts = [];
  let offset = 0;
  for (const { course, code, start } of directory.references(value, source)) {
    parts.push(
      value.slice(offset, start),
      <CourseLink key={start} id={course.id} code={code} visit={visit} />,
    );
    offset = start + code.length;
  }
  parts.push(value.slice(offset));
  return parts;
}

export default function RegistrationRules({
  course,
  priority,
  ...navigation
}: Navigation & { course: CatalogEntry; priority?: PriorityMatch }) {
  const { id } = course;
  const live = "sections" in course;
  const fields = navigation.directory.ruleFields(course);
  if (live && !fields) {
    return (
      <Alert>
        <AlertDescription>
          Registration rules unavailable. Check with the NU Registrar.
        </AlertDescription>
      </Alert>
    );
  }
  const entries: Array<{ label: string; value: React.ReactNode; mine?: boolean }> = [];
  if (priority?.label === "Needs review" || priority?.label === "No matching group") {
    entries.push({ label: priority.label, value: priority.explanation });
  }
  for (const [index, value] of (fields ?? []).entries()) {
    if (!value.trim()) {
      continue;
    }
    const label =
      index >= 3 && value.startsWith("Instructor's Permission Required")
        ? "Permission required"
        : ruleLabel(index);
    entries.push({
      label,
      value: index < 3 ? linkCourses(value, id, navigation) : value,
      mine: index >= 3 && priority?.label === `P${index - 2}`,
    });
  }
  if (fields?.length === 7 && fields.slice(3).every((value) => !value.trim())) {
    entries.push({ label: "Priority", value: "Open to all (blank priorities)" });
  }
  const related = navigation.directory.related.get(id);
  if (related) {
    entries.push({
      label: "Listed as a prerequisite for",
      value: (
        <ul className="grid gap-1.5">
          {[...related].map((course) => (
            <li key={course.id}>
              <CourseLink id={course.id} code={course.code} visit={navigation.visit} />{" "}
              {course.title}
              {!("sections" in course) && course.listing && (
                <span className="text-xs text-muted-foreground"> ({course.listing.term})</span>
              )}
            </li>
          ))}
        </ul>
      ),
    });
  }
  if (!entries.length) {
    return live ? <p>No requirements or priorities listed.</p> : null;
  }
  return (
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
            {mine && typeof value === "string" && priority?.matchedGroups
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
  );
}
