import { PriorityControls } from "./priority-controls";
import type { Priorities } from "@/hooks/use-priorities";
import type { CatalogInfo } from "@/lib/catalog";
import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ComboboxStatus } from "@ui-sdk/react/combobox";
import { ArrowRight, CalendarDays, Search, X } from "lucide-react";
import { instructorMatches, search } from "@sabaq/shared";
import type { Course, Plan } from "@sabaq/shared";
import { eventFill, instructorLabel } from "@/lib/format";
import {
  Sidebar,
  SidebarHeader,
  SidebarTrigger,
  SidebarFooter,
  SidebarContent,
  SidebarGroup,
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
const catalogOption = "/catalog";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Almaty",
});

function CatalogStatus({ info, failed }: { info?: CatalogInfo; failed: boolean }) {
  const known = info && Number.isFinite(Date.parse(info.stamp)) ? info : null;
  return (
    <SidebarFooter className="gap-1 border-t px-4 py-3 text-xs text-muted-foreground">
      {known && (failed || known.delayed) && (
        <>
          <p role="status" className="font-medium text-warning">
            {failed
              ? "Catalog refresh failed. Showing the last available schedule."
              : "Schedule verification delayed"}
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
      {known?.changed && (
        <span>
          Last change synced{" "}
          <time dateTime={known.changed}>{dateFormat.format(new Date(known.changed))}</time>
        </span>
      )}
      {known?.checked && (
        <span>
          Checked <time dateTime={known.checked}>{dateFormat.format(new Date(known.checked))}</time>
        </span>
      )}
      <div className="flex gap-4">
        {known && (
          <a className="underline-offset-4 hover:underline" href="/changes">
            See changes
          </a>
        )}
        <a className="underline-offset-4 hover:underline" href="/privacy">
          Privacy
        </a>
      </div>
    </SidebarFooter>
  );
}

export function CourseSidebar({
  priorities,
  info,
  failed,
  catalog,
  chosen,
  current,
  readonly,
  loading,
  retry,
  open,
  remove,
}: {
  priorities: Priorities;
  info?: CatalogInfo;
  failed: boolean;
  catalog: Array<Course>;
  chosen: Array<{ item: Plan["courses"][number]; c: Course | undefined; color: number }>;
  current: string;
  readonly: boolean;
  loading: boolean;
  retry: () => void;
  open: (id: string, section?: string) => void;
  remove: (id: string) => void;
}) {
  const [selected, setSelected] = useState<Array<string>>([]);
  const [browse, setBrowse] = useState(false);
  const { results: matches } = priorities;
  const [q, setQuery] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const navigate = useNavigate();
  const text = q.trim();
  function query(value: string) {
    setQuery(value);
    setLimit(pageSize);
  }
  const { isMobile, open: sidebarOpen, setOpenMobile } = useSidebar();
  const results = useMemo(
    () =>
      text || selected.length
        ? catalog.filter(
            (c) =>
              (!selected.length || selected.includes(matches.get(c.id)?.label ?? "")) &&
              (!text || search(c, text)),
          )
        : [],
    [catalog, text, selected, matches],
  );
  const visible = results.slice(0, limit);
  const showCatalogSearch =
    text && !selected.length && catalog.length > 0 && results.length <= limit;
  function loadMore() {
    if (limit < results.length) {
      setLimit(limit + pageSize);
    }
  }
  function openCourse(id: string, section?: string) {
    query("");
    setBrowse(false);
    if (isMobile) {
      setOpenMobile(false);
    }
    open(id, section);
  }
  return (
    <Sidebar>
      <SidebarHeader className="gap-0 px-4 py-0">
        <div className="flex h-14 items-center gap-1">
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <CalendarDays />
            sabaq
          </h1>
          <a
            className="ml-auto p-2 text-sm font-medium text-muted-foreground hover:text-foreground"
            href="/catalog"
          >
            Catalog
          </a>
          {(isMobile || sidebarOpen) && <SidebarTrigger />}
        </div>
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
              open={!!text || (browse && !!selected.length)}
              onOpenChange={(next) => {
                setBrowse(next);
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
                if (value === catalogOption) {
                  void navigate({ to: catalogOption, search: { q: text } });
                } else if (typeof value === "string") {
                  const [id, section] = value.split("/");
                  openCourse(id, section);
                }
              }}
            >
              <ComboboxInput
                aria-label="Search courses"
                onFocus={() => setBrowse(true)}
                onClick={() => setBrowse(true)}
                placeholder={
                  selected.length
                    ? "Search " + results.length + " filtered courses"
                    : "Course, code or instructor"
                }
                showTrigger={false}
                showClear={!!q}
              >
                <InputGroupAddon>
                  <Search />
                </InputGroupAddon>
              </ComboboxInput>
              <ComboboxContent className="max-md:min-w-60">
                {!results.length && (
                  <ComboboxStatus className="py-2 text-center text-sm text-muted-foreground">
                    No courses found
                  </ComboboxStatus>
                )}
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
                            {chosen.some(({ item }) => item.id === c.id) && (
                              <span className="ml-auto text-xs text-muted-foreground">In plan</span>
                            )}
                          </div>
                          {matches.has(c.id) && (
                            <Badge variant="outline" title={matches.get(c.id)?.explanation}>
                              {matches.get(c.id)?.label}
                            </Badge>
                          )}
                          <span className="text-xs font-normal text-muted-foreground">
                            {c.title}
                          </span>
                        </div>
                      </ComboboxItem>
                      {text &&
                        instructorMatches(c, text).map((s) => (
                          <ComboboxItem key={s.id} value={c.id + "/" + s.id}>
                            {s.id} /{" "}
                            {[...new Set(s.meetings.map((m) => instructorLabel(m.faculty)))].join(
                              ", ",
                            )}
                          </ComboboxItem>
                        ))}
                    </div>
                  ))}
                  {showCatalogSearch && (
                    <ComboboxItem
                      value={catalogOption}
                      className="cursor-pointer justify-center gap-1 pr-3"
                    >
                      Search the course catalog
                      <ArrowRight aria-hidden="true" />
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>
        )}
        {!readonly && (
          <PriorityControls
            priorities={priorities}
            selected={selected}
            apply={(values) => {
              setSelected(values);
              query("");
              setBrowse(false);
            }}
          />
        )}
      </SidebarHeader>
      <Separator />
      <SidebarContent>
        <SidebarGroup>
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
          ) : !chosen.length ? (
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
            {chosen.map(({ item, c, color }) => (
              <SidebarMenuItem key={item.id}>
                <SidebarMenuButton
                  size="lg"
                  className="course-row relative pl-[19px] group-has-data-[sidebar=menu-action]/menu-item:pr-9 data-active:font-normal"
                  isActive={current === item.id}
                  aria-pressed={current === item.id}
                  title={c?.title}
                  style={{ "--course-color": eventFill(color) } as React.CSSProperties}
                  onClick={() => openCourse(current === item.id ? "" : item.id)}
                >
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="flex min-w-0 items-baseline gap-1.5">
                      <b className="shrink-0">{c?.code ?? item.id}</b>
                      {c && matches.has(c.id) && (
                        <span
                          className="truncate text-xs text-muted-foreground"
                          title={matches.get(c.id)?.explanation}
                        >
                          {matches.get(c.id)?.label}
                        </span>
                      )}
                      {c && (
                        <span className="truncate text-xs text-muted-foreground">
                          {item.sections
                            .map((id) =>
                              c.sections.some((s) => s.id === id) ? id : id + " (unavailable)",
                            )
                            .join(", ") || "Choose sections"}
                        </span>
                      )}
                    </span>
                    <span
                      className={c ? "truncate text-xs" : "truncate text-xs text-muted-foreground"}
                    >
                      {c?.title ?? "Unavailable course"}
                    </span>
                  </span>
                  <Badge variant="secondary" className="credit-value border-0">
                    {c?.credits ?? "?"} ECTS
                  </Badge>
                </SidebarMenuButton>
                {!readonly && (
                  <SidebarMenuAction
                    className="right-2 -translate-y-1/2 peer-data-[size=lg]/menu-button:top-1/2"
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
      <CatalogStatus info={info} failed={failed} />
    </Sidebar>
  );
}
