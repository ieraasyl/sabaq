import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useMemo, useState } from "react";
import { CalendarDays, ExternalLink, Search, X } from "lucide-react";
import { instructorMatches, search } from "@sabaq/shared";
import type { Course, Plan } from "@sabaq/shared";
import { instructorLabel } from "@/lib/format";
import {
  Sidebar,
  SidebarHeader,
  SidebarFooter,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuAction,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  Combobox,
  ComboboxInput,
  ComboboxList,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
} from "@/components/ui/combobox";
import { InputGroupAddon } from "@/components/ui/input-group";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyMedia,
} from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { Separator } from "@/components/ui/separator";

const pageSize = 12;

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Almaty",
});

function CatalogStatus({ term }: { term: string }) {
  const { data } = useQuery({
    queryKey: ["terms"],
    refetchInterval: 5 * 60_000,
    queryFn: async () => {
      const response = await api.terms.$get();
      if (!response.ok) {
        throw Error("Unable to load catalog dates");
      }
      return response.json();
    },
  });
  const info = data?.find((item) => item.term === term);
  if (!info || !Number.isFinite(Date.parse(info.stamp))) {
    return null;
  }
  return (
    <>
      {info.delayed && (
        <>
          <p role="status" className="font-medium text-warning">
            Schedule verification delayed
          </p>
          <a
            className="w-fit underline-offset-4 hover:underline"
            href="https://registrar.nu.edu.kz/course-schedules"
            target="_blank"
            rel="noreferrer"
          >
            Check NU Registrar
          </a>
        </>
      )}
      <span>
        Updated <time dateTime={info.stamp}>{dateFormat.format(new Date(info.stamp))}</time>
      </span>
      {info.checked && (
        <span>
          Checked <time dateTime={info.checked}>{dateFormat.format(new Date(info.checked))}</time>
        </span>
      )}
    </>
  );
}

export function CourseSidebar({
  term,
  catalog,
  courses,
  current,
  readonly,
  loading,
  retry,
  open,
  remove,
}: {
  term: string;
  catalog: Array<Course>;
  courses: Plan["courses"];
  current: string;
  readonly: boolean;
  loading: boolean;
  retry: () => void;
  open: (id: string, section?: string) => void;
  remove: (id: string) => void;
}) {
  const [q, setQuery] = useState("");
  const [limit, setLimit] = useState(pageSize);
  function query(value: string) {
    setQuery(value);
    setLimit(pageSize);
  }
  const { isMobile, setOpenMobile } = useSidebar();
  const results = useMemo(
    () => (q.trim() ? catalog.filter((c) => search(c, q)) : []),
    [catalog, q],
  );
  const visible = results.slice(0, limit);
  function loadMore() {
    if (limit < results.length) {
      setLimit(limit + pageSize);
    }
  }
  const chosen = courses.map((item) => ({ item, c: catalog.find((c) => c.id === item.id) }));
  function navigate(id: string, section?: string) {
    query("");
    if (isMobile) {
      setOpenMobile(false);
    }
    open(id, section);
  }
  return (
    <Sidebar>
      <SidebarHeader className="gap-0 px-4 py-0">
        <h1 className="flex h-14 items-center gap-2 text-xl font-bold tracking-tight">
          <CalendarDays />
          sabaq
        </h1>
        {!readonly && (
          <div className="grid h-14 items-center">
            <Combobox<string>
              filter={false}
              onHighlight={(value) => {
                if (value && value.split("/")[0] === visible.at(-1)?.id) {
                  loadMore();
                }
              }}
              autoHighlight
              value={null}
              query={q}
              open={!!q.trim()}
              onOpenChange={(next) => {
                if (!next) {
                  query("");
                }
              }}
              onQueryChange={(next, details) => {
                if (details.reason === "input-change" || details.reason === "clear-press") {
                  query(next);
                }
              }}
              onValueChange={(value) => {
                if (typeof value === "string") {
                  const [id, section] = value.split("/");
                  navigate(id, section);
                }
              }}
            >
              <ComboboxInput
                aria-label="Search courses"
                placeholder="Course, code or instructor"
                showTrigger={false}
                showClear={!!q}
              >
                <InputGroupAddon>
                  <Search />
                </InputGroupAddon>
              </ComboboxInput>
              <ComboboxContent>
                <ComboboxEmpty>No courses found</ComboboxEmpty>
                <ComboboxList
                  onScroll={({ currentTarget: list }) => {
                    if (list.scrollTop + list.clientHeight >= list.scrollHeight - 1) {
                      loadMore();
                    }
                  }}
                >
                  {visible.map((c) => (
                    <div key={c.id}>
                      <ComboboxItem value={c.id} className="pr-3">
                        <div className="grid min-w-0 flex-1 gap-0.5">
                          <div className="flex items-baseline gap-2 whitespace-nowrap">
                            <span className="truncate font-semibold" title={c.code}>
                              {c.code}
                            </span>
                            <span className="text-xs font-normal text-muted-foreground">
                              {c.credits} ECTS
                            </span>
                            {courses.some((item) => item.id === c.id) && (
                              <span className="ml-auto text-xs text-muted-foreground">In plan</span>
                            )}
                          </div>
                          <span className="text-xs font-normal text-muted-foreground">
                            {c.title}
                          </span>
                        </div>
                      </ComboboxItem>
                      {instructorMatches(c, q).map((s) => (
                        <ComboboxItem key={s.id} value={c.id + "/" + s.id}>
                          {s.id} /{" "}
                          {[...new Set(s.meetings.map((m) => instructorLabel(m.faculty)))].join(
                            ", ",
                          )}
                        </ComboboxItem>
                      ))}
                    </div>
                  ))}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>
        )}
      </SidebarHeader>
      <Separator />
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="justify-between px-2">
            Courses
            <Badge variant="secondary">
              {chosen.reduce((total, { c }) => total + (c?.credits ?? 0), 0)} ECTS
            </Badge>
          </SidebarGroupLabel>
          {loading ? (
            <div className="flex items-center gap-2 p-2 text-sm">
              <Spinner />
              Loading courses
            </div>
          ) : !catalog.length ? (
            <Alert variant="destructive">
              <AlertDescription>
                Catalog unavailable.
                <Button size="sm" variant="outline" onClick={retry}>
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          ) : !courses.length ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <CalendarDays />
                </EmptyMedia>
                <EmptyTitle>No courses yet</EmptyTitle>
                <EmptyDescription>
                  {readonly
                    ? "This plan is empty."
                    : "Search by code, title or instructor to add a course."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : null}
          <SidebarMenu>
            {chosen.map(({ item, c }) => (
              <SidebarMenuItem key={item.id}>
                <SidebarMenuButton
                  size="lg"
                  className="pl-2"
                  isActive={current === item.id}
                  aria-pressed={current === item.id}
                  title={c?.title}
                  onClick={() => navigate(current === item.id ? "" : item.id)}
                >
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <b className="truncate">{c?.code ?? item.id}</b>
                    <span className="truncate text-xs text-muted-foreground">
                      {!c
                        ? "Unavailable course"
                        : item.sections
                            .map((id) =>
                              c.sections.some((s) => s.id === id) ? id : id + " (unavailable)",
                            )
                            .join(", ") || "Choose sections"}
                    </span>
                  </span>
                  <Badge variant="outline">{c?.credits ?? "?"} ECTS</Badge>
                </SidebarMenuButton>
                {!readonly && (
                  <SidebarMenuAction
                    className="-translate-y-1/2 peer-data-[size=lg]/menu-button:top-1/2"
                    aria-label={"Remove " + (c?.code ?? item.id)}
                    onClick={() => remove(item.id)}
                  >
                    <X />
                  </SidebarMenuAction>
                )}
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-1 border-t px-4 py-3 text-xs text-muted-foreground">
        <CatalogStatus term={term} />
        <a
          href="https://github.com/ieraasyl/sabaq"
          target="_blank"
          rel="noreferrer"
          className="inline-flex w-fit items-center gap-1 underline-offset-4 hover:underline"
        >
          GitHub <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      </SidebarFooter>
    </Sidebar>
  );
}
