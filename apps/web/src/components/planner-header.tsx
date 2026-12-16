import { ThemeButton, modes } from "./theme-switcher";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import { ButtonGroup } from "@/components/ui/button-group";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  CalendarDays,
  Ellipsis,
  Undo2,
  WandSparkles,
  Redo2,
  Download,
  Image,
  Plus,
  ChevronDown,
  Copy,
  Pencil,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShareDialog } from "./share-dialog";
import { useTheme } from "@/hooks/use-theme";
import type { Theme } from "@/hooks/use-theme";
import type { Plans } from "@/hooks/use-plans";
import { blank } from "@/lib/storage";
import type { Named } from "@/lib/storage";
import type { Action } from "./plan-dialog";
export function PlannerHeader({
  library,
  shared,
  ask,
  tell,
  png,
  ics,
  generate,
  menuButton,
}: {
  library: Plans;
  shared: boolean;
  ask: (action: Action) => void;
  tell: (message: string) => void;
  png: () => Promise<void>;
  ics: () => void;
  generate?: () => void;
  menuButton: React.Ref<HTMLButtonElement>;
}) {
  const { plans, active, plan, edit, create, remove, select, canUndo, canRedo, undo, redo } =
    library;
  const { name, term } = plan;
  const appearance = useTheme();
  const { isMobile, open } = useSidebar();
  function add(p: Named, title = "New plan") {
    ask({
      title,
      name: p.name,
      description: "Saved in this browser.",
      confirm: "Save",
      submit: (label) => {
        if (create({ ...p, name: label }) && shared) {
          location.assign("/");
        }
      },
    });
  }
  const planItems = (
    <>
      <DropdownMenuItem onSelect={() => add(blank(term, "New plan"))}>
        <Plus />
        New plan
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={() =>
          ask({
            title: "Rename plan",
            name,
            description: "Choose a name for this local plan.",
            confirm: "Save",
            submit: (label) => edit({ name: label }),
          })
        }
      >
        <Pencil />
        Rename
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => add({ ...plan, name: name + " copy" }, "Duplicate plan")}>
        <Copy />
        Duplicate
      </DropdownMenuItem>
      <DropdownMenuItem
        variant="destructive"
        onSelect={() =>
          ask({
            title: "Delete plan?",
            description: "Remove " + name + " from this browser?",
            confirm: "Delete",
            submit: remove,
          })
        }
      >
        <Trash2 />
        Delete
      </DropdownMenuItem>
    </>
  );
  const exportItems = (
    <>
      <DropdownMenuItem onSelect={ics}>
        <CalendarDays />
        Google Calendar (.ics)
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={png}>
        <Image />
        Image (.png)
      </DropdownMenuItem>
    </>
  );
  return (
    <header className="planner-header @container flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
      {(isMobile || !open) && <SidebarTrigger className="-ml-2" />}
      {shared ? (
        <>
          <Badge variant="secondary">Shared preview</Badge>
          <Button size="sm" onClick={() => add(plan, "Save a copy")}>
            Save a copy
          </Button>
          <Button size="sm" variant="ghost" className="@max-2xl:hidden" render={<a href="/" />}>
            My plans
          </Button>
        </>
      ) : (
        <>
          <Select
            value={String(active)}
            onValueChange={(value) => {
              if (value !== null && Number(value) !== active) {
                select(Number(value));
              }
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label="Plan"
              title={name}
              className="w-40 @max-2xl:w-auto @max-2xl:max-w-64 @max-2xl:min-w-16 @max-2xl:flex-1"
            >
              <SelectValue className="block! truncate" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {plans.map((p, i) => (
                  <SelectItem key={i} value={String(i)}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="@max-2xl:hidden"
                  aria-label="Plan actions"
                />
              }
            >
              <Ellipsis />
            </DropdownMenuTrigger>
            <DropdownMenuContent>{planItems}</DropdownMenuContent>
          </DropdownMenu>
          <ButtonGroup aria-label="Edit history">
            <Button
              variant="outline"
              size="sm"
              className="@max-3xl:size-8 @max-3xl:p-0"
              title="Undo"
              disabled={!canUndo}
              onClick={undo}
            >
              <Undo2 />
              <span className="@max-3xl:sr-only">Undo</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="@max-3xl:size-8 @max-3xl:p-0"
              title="Redo"
              disabled={!canRedo}
              onClick={redo}
            >
              <Redo2 />
              <span className="@max-3xl:sr-only">Redo</span>
            </Button>
          </ButtonGroup>
        </>
      )}
      <div className="ml-auto flex items-center gap-2">
        <div className="header-tools flex items-center gap-1 @max-2xl:hidden">
          <Button
            variant="ghost"
            size="icon-sm"
            title="GitHub"
            aria-label="GitHub"
            render={<a href="https://github.com/ieraasyl/sabaq" target="_blank" rel="noreferrer" />}
          >
            <span aria-hidden="true" className="size-4 bg-current mask-[url(/github.svg)]" />
          </Button>
          <ThemeButton {...appearance} />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="sm" title="Export" className="@max-2xl:hidden" />
            }
          >
            <Download />
            Export
            <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>{exportItems}</DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {!shared && <ShareDialog plan={plan} tell={tell} />}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                ref={menuButton}
                variant="ghost"
                size="icon-sm"
                className="-mr-2 @2xl:hidden"
                aria-label="More"
              />
            }
          >
            <Ellipsis />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-56">
            {generate && (
              <>
                <DropdownMenuItem onSelect={generate}>
                  <WandSparkles />
                  Generate schedules
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            {shared ? (
              <DropdownMenuItem render={<a href="/" />}>
                <CalendarDays />
                My plans
              </DropdownMenuItem>
            ) : (
              planItems
            )}
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Export</DropdownMenuLabel>
              {exportItems}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Theme</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                aria-label="Theme"
                value={appearance.theme}
                onValueChange={(value) => appearance.chooseTheme(value as Theme)}
              >
                {(["light", "dark", "system"] as const).map((value) => {
                  const Icon = modes[value].icon;
                  return (
                    <DropdownMenuRadioItem key={value} value={value} className="capitalize">
                      <Icon />
                      {value}
                    </DropdownMenuRadioItem>
                  );
                })}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              render={
                <a href="https://github.com/ieraasyl/sabaq" target="_blank" rel="noreferrer" />
              }
            >
              <span aria-hidden="true" className="size-4 bg-current mask-[url(/github.svg)]" />
              GitHub
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
