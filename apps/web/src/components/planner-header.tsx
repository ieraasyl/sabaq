import { ThemeSwitcher } from "./theme-switcher";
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
} from "@/components/ui/dropdown-menu";
import {
  CalendarDays,
  WandSparkles,
  Ellipsis,
  Undo2,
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
  generateButton,
}: {
  library: Plans;
  shared: boolean;
  ask: (action: Action) => void;
  tell: (message: string) => void;
  png: () => Promise<void>;
  ics: () => void;
  generate?: () => void;
  generateButton: React.Ref<HTMLButtonElement>;
}) {
  const { plans, active, plan, edit, create, remove, select, canUndo, canRedo, undo, redo } =
    library;
  const { name, term } = plan;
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
  return (
    <header className="@container flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
      {(isMobile || !open) && <SidebarTrigger className="-ml-2" />}
      {shared ? (
        <>
          <Badge variant="secondary">Shared preview</Badge>
          <Button size="sm" onClick={() => add(plan, "Save a copy")}>
            Save a copy
          </Button>
          <Button size="sm" variant="ghost" render={<a href="/" />}>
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
            <SelectTrigger size="sm" aria-label="Plan" title={name} className="w-40 @max-md:w-28">
              <SelectValue className="truncate" />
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
              render={<Button variant="ghost" size="icon-sm" aria-label="Plan actions" />}
            >
              <Ellipsis />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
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
              <DropdownMenuItem
                onSelect={() => add({ ...plan, name: name + " copy" }, "Duplicate plan")}
              >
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
            </DropdownMenuContent>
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
      <span className="grow" />
      {generate && (
        <Button
          size="sm"
          variant="outline"
          ref={generateButton}
          onClick={generate}
          title="Generate schedules"
          className="@max-xl:size-8 @max-xl:p-0"
        >
          <WandSparkles />
          <span className="@max-xl:sr-only">Generate schedules</span>
        </Button>
      )}
      <div className="header-tools flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          title="GitHub"
          aria-label="GitHub"
          render={<a href="https://github.com/ieraasyl/sabaq" target="_blank" rel="noreferrer" />}
        >
          <span aria-hidden="true" className="size-4 bg-current mask-[url(/github.svg)]" />
        </Button>
        <ThemeSwitcher />
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              size="sm"
              title="Export"
              className="@max-md:size-8 @max-md:p-0"
            />
          }
        >
          <Download data-icon="inline-start" />
          <span className="@max-md:sr-only">Export</span>
          <ChevronDown className="@max-md:hidden" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={ics}>
              <CalendarDays />
              Google Calendar (.ics)
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={png}>
              <Image />
              Image (.png)
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {!shared && <ShareDialog plan={plan} tell={tell} />}
    </header>
  );
}
