import { useMemo, useState } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { ArrowLeft, Search } from "lucide-react";
import { matchesCourse, search } from "@sabaq/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { useCourseDirectory } from "@/hooks/use-course-directory";
import { savedPriorities } from "@/hooks/use-priorities";
import { semesterName } from "@/lib/format";
import { CourseDetails } from "./course-details";
import { ThemeSwitcher } from "./theme-switcher";

const route = getRouteApi("/catalog");

export function CourseCatalog() {
  const term = route.useLoaderData();
  const { q = "" } = route.useSearch();
  const navigate = route.useNavigate();
  const [selected, select] = useState("");
  const { catalog, directory, history } = useCourseDirectory(term, true);
  const priorities = useMemo(
    () => savedPriorities(term, catalog.data?.courses ?? []),
    [term, catalog.data?.courses],
  );
  const courses = useMemo(
    () => [...directory.courses.values()].sort((a, b) => a.code.localeCompare(b.code)),
    [directory],
  );
  const text = q.trim();
  const results = text
    ? courses.filter((course) =>
        "sections" in course ? search(course, text) : matchesCourse(course, text),
      )
    : courses;
  const current = directory.courses.get(selected);
  const semester = semesterName(term);
  const loading = catalog.isPending || history.isPending;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-4 px-4 py-4 text-sm sm:px-6">
      <header className="grid gap-4">
        <div className="flex items-center justify-between">
          <Button size="sm" variant="ghost" className="-ml-2" render={<a href="/" />}>
            <ArrowLeft data-icon="inline-start" />
            Back to planner
          </Button>
          <ThemeSwitcher />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Course catalog</h1>
      </header>
      <div className="sticky top-0 grid gap-4 border-b bg-background py-2">
        <InputGroup>
          <InputGroupInput
            type="search"
            aria-label="Search catalog"
            placeholder="Code, title or current instructor"
            defaultValue={q}
            onChange={(event) => {
              void navigate({ search: { q: event.target.value || undefined }, replace: true });
              window.scrollTo(0, 0);
            }}
          />
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
        </InputGroup>
        <div className="flex justify-between text-xs font-medium text-muted-foreground">
          <span>Course</span>
          <span>Last scheduled</span>
        </div>
      </div>
      {loading ? (
        <div role="status" className="flex items-center gap-2">
          <Spinner /> Loading courses
        </div>
      ) : !catalog.data?.courses.length ? (
        <Alert variant="destructive">
          <AlertDescription>
            Catalog unavailable.
            <Button size="sm" variant="outline" onClick={() => void catalog.refetch()}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <>
          {history.isError && (
            <Alert>
              <AlertDescription>
                Past courses unavailable.
                <Button size="sm" variant="outline" onClick={() => void history.refetch()}>
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {results.length ? (
            <ul className="-mt-4 divide-y">
              {results.map((course) => (
                <li key={course.id}>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    className="grid w-full cursor-pointer scroll-mt-24 grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1 py-3 text-left hover:bg-muted/50 focus-visible:outline-ring sm:grid-cols-[9rem_1fr_auto]"
                    onClick={() => select(course.id)}
                  >
                    <span className="font-semibold">{course.code}</span>
                    <span className="max-sm:col-span-2 max-sm:row-start-2">{course.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {"sections" in course
                        ? semester
                        : (directory.scheduled(course)[0]?.term ?? "Requirements only")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No matching courses</EmptyTitle>
              </EmptyHeader>
            </Empty>
          )}
        </>
      )}
      {current && (
        <CourseDetails
          open
          current={current}
          directory={directory}
          priorities={priorities}
          onOpenChange={(open) => {
            if (!open) {
              select("");
            }
          }}
        />
      )}
    </main>
  );
}
