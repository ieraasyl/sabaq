import { useState } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
export type Action = {
  title: string;
  name?: string;
  description: string;
  submit: (name: string) => void;
  confirm: string;
};
export function PlanDialog({ action, close }: { action: Action; close: () => void }) {
  const [open, setOpen] = useState(true);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(open) => {
        if (!open) {
          close();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{action.title}</DialogTitle>
          <DialogDescription>{action.description}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            const value = String(new FormData(e.currentTarget).get("name") ?? "").trim();
            if (action.name !== undefined && !value) {
              return;
            }
            action.submit(value);
            setOpen(false);
          }}
        >
          {action.name !== undefined && (
            <Field>
              <FieldLabel htmlFor="plan-name">Plan name</FieldLabel>
              <Input
                id="plan-name"
                name="name"
                defaultValue={action.name}
                required
                pattern=".*\S.*"
                maxLength={100}
                onFocus={(e) => e.currentTarget.select()}
              />
            </Field>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant={action.confirm === "Delete" ? "destructive" : "default"}>
              {action.confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
