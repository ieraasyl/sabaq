import React from "react";
import {
  Combobox as ComboboxPrimitiveCombobox,
  ComboboxChip as ComboboxPrimitiveComboboxChip,
  ComboboxChipRemove as ComboboxPrimitiveComboboxChipRemove,
  ComboboxChips as ComboboxPrimitiveComboboxChips,
  ComboboxClear as ComboboxPrimitiveComboboxClear,
  ComboboxContent as ComboboxPrimitiveComboboxContent,
  ComboboxEmpty as ComboboxPrimitiveComboboxEmpty,
  ComboboxGroup as ComboboxPrimitiveComboboxGroup,
  ComboboxGroupLabel as ComboboxPrimitiveComboboxGroupLabel,
  ComboboxInput as ComboboxPrimitiveComboboxInput,
  ComboboxItem as ComboboxPrimitiveComboboxItem,
  ComboboxItemIndicator as ComboboxPrimitiveComboboxItemIndicator,
  ComboboxList as ComboboxPrimitiveComboboxList,
  ComboboxSeparator as ComboboxPrimitiveComboboxSeparator,
  ComboboxTrigger as ComboboxPrimitiveComboboxTrigger,
  ComboboxValue as ComboboxPrimitiveComboboxValue,
} from "@ui-sdk/react/combobox";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton } from "@/components/ui/input-group";
import { ChevronDownIcon, XIcon, CheckIcon } from "lucide-react";

const Combobox = ComboboxPrimitiveCombobox;

function ComboboxValue({
  children,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitiveComboboxValue>, "children"> & {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  children?: React.ReactNode | ((value: any) => React.ReactNode);
}) {
  return (
    <ComboboxPrimitiveComboboxValue {...props}>
      {typeof children === "function" ? (state) => children(state.value) : children}
    </ComboboxPrimitiveComboboxValue>
  );
}

function ComboboxTrigger({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitiveComboboxTrigger>, "children"> & {
  children?: React.ReactNode;
}) {
  return (
    <ComboboxPrimitiveComboboxTrigger
      className={cn("[&_svg:not([class*='size-'])]:size-4", className)}
      {...props}
    >
      {children}
      <ChevronDownIcon className="pointer-events-none size-4 text-muted-foreground" />
    </ComboboxPrimitiveComboboxTrigger>
  );
}

function ComboboxClear({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitiveComboboxClear>) {
  return (
    <ComboboxPrimitiveComboboxClear
      render={<InputGroupButton variant="ghost" size="icon-xs" />}
      className={cn(className)}
      {...props}
    >
      <XIcon className="pointer-events-none" />
    </ComboboxPrimitiveComboboxClear>
  );
}

function ComboboxInput({
  className,
  children,
  disabled = false,
  showTrigger = true,
  showClear = false,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitiveComboboxInput> & {
  children?: React.ReactNode;
  showTrigger?: boolean;
  showClear?: boolean;
}) {
  return (
    <InputGroup className={cn("w-auto", className)}>
      <ComboboxPrimitiveComboboxInput
        disabled={disabled}
        render={
          <input
            data-slot="input-group-control"
            className="h-9 w-full min-w-0 flex-1 rounded-none border-0 border-transparent bg-transparent px-3 py-1 text-base shadow-none ring-0 transition-[color,box-shadow,background-color] outline-none file:h-7 file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-0 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-0 aria-invalid:ring-destructive/20 md:text-sm dark:bg-transparent dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40"
          />
        }
        {...props}
      />
      <InputGroupAddon align="inline-end">
        {showTrigger && (
          <ComboboxPrimitiveComboboxTrigger
            render={<InputGroupButton size="icon-xs" variant="ghost" />}
            className="group-has-data-[slot=combobox-clear]/input-group:hidden data-pressed:bg-transparent [&_svg:not([class*='size-'])]:size-4"
            disabled={disabled}
          >
            <ChevronDownIcon className="pointer-events-none size-4 text-muted-foreground" />
          </ComboboxPrimitiveComboboxTrigger>
        )}
        {showClear && <ComboboxClear disabled={disabled} />}
      </InputGroupAddon>
      {children}
    </InputGroup>
  );
}

function ComboboxContent({
  className,
  side = "bottom",
  sideOffset = 6,
  align = "start",
  alignOffset = 0,
  anchor,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitiveComboboxContent>, "anchor"> & {
  anchor?:
    | React.ComponentProps<typeof ComboboxPrimitiveComboboxContent>["anchor"]
    | React.RefObject<HTMLElement | null>;
}) {
  return (
    <ComboboxPrimitiveComboboxContent
      side={side}
      sideOffset={sideOffset}
      align={align}
      alignOffset={alignOffset}
      anchor={
        typeof anchor === "object" && anchor !== null && "current" in anchor
          ? anchor.current
          : anchor
      }
      data-chips={!!anchor}
      className={cn(
        "group/combobox-content max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) min-w-[calc(var(--anchor-width)+--spacing(7))] origin-(--transform-origin) overflow-hidden rounded-3xl text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-100 data-[chips=true]:min-w-(--anchor-width) data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 *:data-[slot=input-group]:m-1.5 *:data-[slot=input-group]:mb-0 *:data-[slot=input-group]:h-8 *:data-[slot=input-group]:border-input/30 *:data-[slot=input-group]:bg-input/50 *:data-[slot=input-group]:shadow-none dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 animate-none! relative bg-popover/70 before:pointer-events-none before:absolute before:inset-0 before:-z-1 before:rounded-[inherit] before:backdrop-blur-2xl before:backdrop-saturate-150 **:data-[slot$=-item]:focus:bg-foreground/10 **:data-[slot$=-item]:data-highlighted:bg-foreground/10 **:data-[slot$=-separator]:bg-foreground/5 **:data-[slot$=-trigger]:focus:bg-foreground/10 **:data-[slot$=-trigger]:aria-expanded:bg-foreground/10! **:data-[variant=destructive]:focus:bg-foreground/10! **:data-[variant=destructive]:text-accent-foreground! **:data-[variant=destructive]:**:text-accent-foreground!",
        className,
      )}
      {...props}
    />
  );
}

function ComboboxList({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitiveComboboxList>, "children"> & {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  children?: React.ReactNode | ((item: any, index: number) => React.ReactNode);
}) {
  return (
    <ComboboxPrimitiveComboboxList
      className={cn(
        "no-scrollbar max-h-[min(calc(--spacing(72)---spacing(9)),calc(var(--available-height)---spacing(9)))] scroll-py-1.5 overflow-y-auto overscroll-contain p-1.5 [--available-height:inherit] data-empty:p-0",
        className,
      )}
      {...props}
    >
      {typeof children === "function"
        ? (state) => state.items.map((item, index) => children(item, index))
        : children}
    </ComboboxPrimitiveComboboxList>
  );
}

function ComboboxItem({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitiveComboboxItem>, "children"> & {
  children?: React.ReactNode;
}) {
  return (
    <ComboboxPrimitiveComboboxItem
      className={cn(
        "relative flex w-full cursor-default items-center gap-2.5 rounded-2xl py-2 pr-8 pl-3 text-sm font-medium outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground not-data-[variant=destructive]:data-highlighted:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      {children}
      <ComboboxPrimitiveComboboxItemIndicator className="pointer-events-none absolute right-2 flex size-4 items-center justify-center">
        <CheckIcon className="pointer-events-none" />
      </ComboboxPrimitiveComboboxItemIndicator>
    </ComboboxPrimitiveComboboxItem>
  );
}

function ComboboxGroup({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitiveComboboxGroup>) {
  return <ComboboxPrimitiveComboboxGroup className={cn(className)} {...props} />;
}

function ComboboxLabel({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitiveComboboxGroupLabel>) {
  return (
    <ComboboxPrimitiveComboboxGroupLabel
      className={cn("px-3 py-2.5 text-xs text-muted-foreground", className)}
      {...props}
    />
  );
}

function ComboboxEmpty({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitiveComboboxEmpty>) {
  return (
    <ComboboxPrimitiveComboboxEmpty
      className={cn(
        "hidden w-full justify-center py-2 text-center text-sm text-muted-foreground group-data-empty/combobox-content:flex",
        className,
      )}
      {...props}
    />
  );
}

function ComboboxSeparator({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitiveComboboxSeparator>) {
  return (
    <ComboboxPrimitiveComboboxSeparator
      className={cn("-mx-1.5 my-1.5 h-px bg-border", className)}
      {...props}
    />
  );
}

function ComboboxChips({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitiveComboboxChips>) {
  return (
    <ComboboxPrimitiveComboboxChips
      className={cn(
        "flex min-h-9 flex-wrap items-center gap-1.5 rounded-3xl border border-transparent bg-input/50 bg-clip-padding px-3 py-1.5 text-sm transition-[color,box-shadow,background-color] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30 has-aria-invalid:border-destructive has-aria-invalid:ring-3 has-aria-invalid:ring-destructive/20 has-data-[slot=combobox-chip]:px-1.5 dark:has-aria-invalid:border-destructive/50 dark:has-aria-invalid:ring-destructive/40",
        className,
      )}
      {...props}
    />
  );
}

function ComboboxChip({
  className,
  children,
  showRemove = true,
  ...props
}: Omit<React.ComponentProps<typeof ComboboxPrimitiveComboboxChip>, "children"> & {
  children?: React.ReactNode;
} & {
  showRemove?: boolean;
}) {
  return (
    <ComboboxPrimitiveComboboxChip
      className={cn(
        "flex h-[calc(--spacing(5.5))] w-fit items-center justify-center gap-1 rounded-3xl bg-input px-2 text-xs font-medium whitespace-nowrap text-foreground has-disabled:pointer-events-none has-disabled:cursor-not-allowed has-disabled:opacity-50 has-data-[slot=button]:pr-0 has-data-[slot=combobox-chip-remove]:pr-0 dark:bg-input/60",
        className,
      )}
      {...props}
    >
      {children}
      {showRemove && (
        <ComboboxPrimitiveComboboxChipRemove
          render={<Button variant="ghost" size="icon-xs" />}
          className="-ml-1 opacity-50 hover:opacity-100"
          aria-label="Remove"
        >
          <XIcon className="pointer-events-none" />
        </ComboboxPrimitiveComboboxChipRemove>
      )}
    </ComboboxPrimitiveComboboxChip>
  );
}

function ComboboxChipsInput({
  className,
  ...props
}: React.ComponentProps<typeof ComboboxPrimitiveComboboxInput>) {
  return (
    <ComboboxPrimitiveComboboxInput
      className={cn("min-w-16 flex-1 outline-none", className)}
      {...props}
    />
  );
}

function useComboboxAnchor() {
  return React.useRef<HTMLDivElement | null>(null);
}

export {
  Combobox,
  ComboboxInput,
  ComboboxContent,
  ComboboxList,
  ComboboxItem,
  ComboboxGroup,
  ComboboxLabel,
  ComboboxEmpty,
  ComboboxSeparator,
  ComboboxChips,
  ComboboxChip,
  ComboboxChipsInput,
  ComboboxTrigger,
  ComboboxValue,
  useComboboxAnchor,
};
