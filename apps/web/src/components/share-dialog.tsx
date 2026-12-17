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
import { ShareVerification } from "./share-verification";

export function ShareDialog({ plan, tell }: { plan: Plan; tell: (message: string) => void }) {
  const [pending, setPending] = useState<Plan>();
  const [copyStatus, setCopyStatus] = useState("");
  const mutation = useMutation(shareMutation);
  const shareUrl = mutation.data ?? "";
  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("Link copied");
    } catch {
      setCopyStatus("Press Copy to copy the link.");
    }
  }

  function share(token?: string) {
    setPending(undefined);
    if (!pending || !token) {
      tell("Verification failed. Allow challenges.cloudflare.com and click Share to try again.");
      return;
    }
    // Resetting the mutation on close detaches these per-request callbacks.
    mutation.mutate(
      { plan: pending, token },
      {
        onSuccess(href) {
          setCopyStatus("");
          void copyLink(href);
        },
        onError(error) {
          tell(error.message);
        },
      },
    );
  }
  return (
    <>
      <Button
        size="sm"
        className="@max-2xl:size-8 @max-2xl:p-0"
        title="Share"
        onClick={() => {
          tell("");
          setPending(plan);
        }}
        disabled={mutation.isPending}
      >
        <Share2 />
        <span className="@max-2xl:sr-only">Share</span>
      </Button>
      <Dialog
        open={!!pending || mutation.isPending || !!shareUrl}
        onOpenChange={(value) => {
          if (!value) {
            setPending(undefined);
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
          {pending ? (
            <ShareVerification finish={share} />
          ) : !shareUrl ? (
            <span role="status">Creating link...</span>
          ) : (
            <>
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
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
