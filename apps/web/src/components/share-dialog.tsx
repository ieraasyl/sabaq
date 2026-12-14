import {
  InputGroup,
  InputGroupInput,
  InputGroupAddon,
  InputGroupButton,
} from "@/components/ui/input-group";
import {
  DialogHeader,
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useState } from "react";
import type { Plan } from "@sabaq/shared";
import { Share2, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMutation } from "@tanstack/react-query";
import { shareMutation } from "@/lib/queries";
export function ShareDialog({ plan, tell }: { plan: Plan; tell: (message: string) => void }) {
  const [copyStatus, setCopyStatus] = useState("");
  const mutation = useMutation(shareMutation);
  const shareUrl = mutation.data ?? "";
  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("Link copied");
    } catch {
      setCopyStatus("Select the link to copy it manually.");
    }
  }

  async function share() {
    try {
      const href = await mutation.mutateAsync(plan);
      tell("");
      setCopyStatus("");
      await copyLink(href);
    } catch (error) {
      tell(error instanceof Error ? error.message : "Sharing failed");
    }
  }
  return (
    <>
      <Button
        size="sm"
        className="@max-md:size-8 @max-md:p-0"
        title="Share"
        onClick={share}
        disabled={mutation.isPending}
      >
        <Share2 data-icon="inline-start" />
        <span className="@max-md:sr-only">Share</span>
      </Button>
      <Dialog
        open={!!shareUrl}
        onOpenChange={(value) => {
          if (!value) {
            mutation.reset();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share schedule</DialogTitle>
            <DialogDescription>
              Anyone with this link can view these sections for 90 days. Your plan name and later
              edits stay private.
            </DialogDescription>
          </DialogHeader>
          <InputGroup>
            <InputGroupInput
              aria-label="Share link"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton aria-label="Copy link" onClick={() => copyLink(shareUrl)}>
                <Copy />
                Copy
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          <span role="status" className="min-h-5 text-sm text-muted-foreground">
            {copyStatus}
          </span>
        </DialogContent>
      </Dialog>
    </>
  );
}
