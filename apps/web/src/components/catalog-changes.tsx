import { useEffect, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { matchesCourse } from "@sabaq/shared";
import type { Section } from "@sabaq/shared";
import type { CatalogUpdate, CourseChange } from "@sabaq/shared/changes";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { sectionDiff } from "@/lib/changes";
import { grouped, ruleLabel } from "@/lib/format";
import { changesQuery } from "@/lib/queries";
import { initial, restore } from "@/lib/storage";
import { ThemeSwitcher } from "./theme-switcher";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "Asia/Almaty",
});

type Side = NonNullable<CourseChange["before"]>;
type Row = { label: string; from: string; to: string };

const countCourses = (n: number) => n + (n === 1 ? " course" : " courses");
const meetingTimes = (section: Section) =>
  [...new Set(grouped(section).map(({ time }) => time))].join(", ");

function courseRows(before: Side, after: Side): Array<Row> {
  const details: Array<Row> = [
    { label: "Code", from: before.code, to: after.code },
    { label: "Title", from: before.title, to: after.title },
    { label: "ECTS", from: String(before.credits), to: String(after.credits) },
    { label: "US credits", from: String(before.us), to: String(after.us) },
  ];
  const [from, to] = [before.rules ?? [], after.rules ?? []];
  const rules = Array.from({ length: Math.max(from.length, to.length) }, (_, i) => ({
    label: ruleLabel(i),
    from: from[i]?.trim() || "None",
    to: to[i]?.trim() || "None",
  }));
  return [...details, ...rules].filter((row) => row.from !== row.to);
}

function Rows({ rows }: { rows: Array<Row> }) {
  return (
    <dl className="grid gap-1">
      {rows.map(({ label, from, to }) => (
        <div key={label} className="grid gap-x-3 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 wrap-anywhere">
            <span className="sr-only">Before: </span>
            <span className="text-muted-foreground line-through">{from}</span>
            <ArrowRight aria-hidden="true" className="mx-1.5 inline size-3.5 align-[-0.125em]" />
            <span className="sr-only">. Now: </span>
            <span>{to}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function SectionChange({ before, after }: { before?: Section; after?: Section }) {
  const section = (after ?? before)!;
  return (
    <li className="grid gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <strong className="font-medium">{section.id}</strong>
        {!before && <Badge variant="secondary">Added</Badge>}
        {!after && <Badge variant="destructive">Removed</Badge>}
        {!(before && after) && (
          <span className="text-muted-foreground">{meetingTimes(section)}</span>
        )}
      </div>
      {before && after && <Rows rows={sectionDiff(before, after)} />}
    </li>
  );
}

function CourseEntry({ course: { before, after } }: { course: CourseChange }) {
  const course = (after ?? before)!;
  const ids = [
    ...new Set([...(before?.sections ?? []), ...(after?.sections ?? [])].map((s) => s.id)),
  ].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const rows = before && after ? courseRows(before, after) : [];
  return (
    <li className="grid gap-2 py-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="font-semibold">{course.code}</h3>
        <span className="text-muted-foreground">{course.title}</span>
        {!before && <Badge variant="secondary">Added</Badge>}
        {!after && <Badge variant="destructive">Removed</Badge>}
      </div>
      {rows.length > 0 && <Rows rows={rows} />}
      {before && after ? (
        ids.length > 0 && (
          <ul className="grid gap-3">
            {ids.map((id) => (
              <SectionChange
                key={id}
                before={before.sections.find((s) => s.id === id)}
                after={after.sections.find((s) => s.id === id)}
              />
            ))}
          </ul>
        )
      ) : (
        <p className="text-muted-foreground">Sections: {ids.join(", ") || "None"}</p>
      )}
    </li>
  );
}

function Update({ update }: { update: CatalogUpdate }) {
  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b pb-2">
        <h2 className="text-lg font-semibold">
          Synced{" "}
          <time dateTime={update.published}>{dateFormat.format(new Date(update.published))}</time>
        </h2>
        <span className="text-muted-foreground">{countCourses(update.courses.length)}</span>
      </div>
      <ul className="divide-y">
        {update.courses.map((course) => (
          <CourseEntry key={course.id} course={course} />
        ))}
      </ul>
    </section>
  );
}

export function CatalogChanges({ term }: { term: string }) {
  const [query, setQuery] = useState("");
  const [mine, setMine] = useState(false);
  const [planned] = useState(
    () =>
      new Set(
        (restore() ?? initial).plans.flatMap((plan) =>
          plan.term === term ? plan.courses.map(({ id }) => id) : [],
        ),
      ),
  );
  const changes = useInfiniteQuery(changesQuery(term));
  const all = changes.data?.pages.flatMap((page) => page.updates) ?? [];
  const searching = !!query.trim();
  const canSearch = !mine || planned.size > 0;
  const { fetchNextPage, hasNextPage, isFetching, isError } = changes;
  // A page of older records may contain only instructor formatting changes.
  const loadMore = canSearch && hasNextPage && (searching || !all.length) && !isError;
  useEffect(() => {
    if (loadMore && !isFetching) {
      void fetchNextPage();
    }
  }, [loadMore, isFetching, fetchNextPage, changes.data?.pages.length]);
  const updates = all.flatMap((update) => {
    const courses = update.courses.filter(
      ({ id, before, after }) =>
        (!mine || planned.has(id)) &&
        (!searching ||
          (before && matchesCourse(before, query)) ||
          (after && matchesCourse(after, query))),
    );
    return courses.length ? [{ ...update, courses }] : [];
  });
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-4 text-sm sm:px-6">
      <header className="grid gap-4">
        <div className="flex items-center justify-between">
          <Button size="sm" variant="ghost" className="-ml-2" render={<a href="/" />}>
            <ArrowLeft />
            Back to planner
          </Button>
          <ThemeSwitcher />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Catalog changes</h1>
            <p role="status" className="text-muted-foreground">
              {mine ? "Only courses in your saved plans" : "All courses updated by the registrar"}
            </p>
          </div>
          <ToggleGroup
            variant="outline"
            size="sm"
            spacing={0}
            aria-label="Show changes for"
            value={[mine ? "mine" : "all"]}
            onValueChange={([next]) => {
              // Pressing the current choice clears the group, so keep it selected.
              if (next) {
                setMine(next === "mine");
              }
            }}
          >
            <ToggleGroupItem value="all">All courses</ToggleGroupItem>
            <ToggleGroupItem value="mine">My courses</ToggleGroupItem>
          </ToggleGroup>
        </div>
        {canSearch && (
          <InputGroup>
            <InputGroupInput
              type="search"
              aria-label="Search course changes"
              placeholder="Search by course code or title"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
          </InputGroup>
        )}
      </header>
      {(changes.isPending || loadMore) && (
        <div role="status" className="flex items-center gap-2">
          <Spinner /> Loading changes
        </div>
      )}
      {updates.map((update) => (
        <Update key={update.published} update={update} />
      ))}
      {changes.data && !updates.length && !loadMore && !isError && (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>
              {searching && canSearch
                ? "No matching changes"
                : all.length || !canSearch
                  ? "No changes to your courses"
                  : "No changes yet"}
            </EmptyTitle>
            <EmptyDescription>
              {searching && canSearch
                ? "Try another course code or title."
                : !all.length && canSearch
                  ? "Updates from the registrar will appear here."
                  : planned.size
                    ? changes.hasNextPage
                      ? "None of the updates loaded so far affect courses in your plans."
                      : "No updates affect courses in your plans."
                    : "Add courses to a plan to see their changes here."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {changes.isError && (
        <Alert variant="destructive">
          <AlertDescription>
            Changes could not be loaded.
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void (changes.isFetchNextPageError ? changes.fetchNextPage() : changes.refetch())
              }
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {canSearch && hasNextPage && !loadMore && !changes.isFetchNextPageError && (
        <Button
          variant="outline"
          className="self-center"
          disabled={changes.isFetching}
          onClick={() => void changes.fetchNextPage()}
        >
          {changes.isFetchingNextPage && <Spinner />}
          Show older
        </Button>
      )}
    </main>
  );
}
