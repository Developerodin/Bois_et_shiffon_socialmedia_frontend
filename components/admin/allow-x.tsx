"use client";

import { useRouter } from "next/navigation";
import { useAsk } from "@/components/admin/use-ask";
import { settingsApi } from "@/components/settings/api";
import { ConfirmDialog } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

// The server's rules (the $10 is its monthly limit for each workspace): change both together.
const ALLOW = ["People there who manage connections can connect one X account for each business.", "Its X posts are paid by us, up to $10 a month for the whole workspace."];
const STOP = ["Nothing more is sent to X from this workspace, starting now.", "Booked X posts don’t go out: each goes back to Approved at its time, and can be posted by hand.", "The X account stays connected."];

/** Let one workspace post to X, or stop it, with what that does said before it is confirmed. Off until a platform admin allows it (owner, 2026-12-18). */
export function AllowX({ workspace, allowed }: { workspace: { id: string; name: string }; allowed: boolean }) {
  const router = useRouter();
  const { ask, run, key, dialog } = useAsk();

  async function change() {
    const now = await settingsApi.setWorkspaceX(workspace.id, !allowed);
    toast({ title: now.allowed ? `${workspace.name} can post to X` : `${workspace.name} can’t post to X any more`, tone: "success" });
    router.refresh();
  }

  return (
    <>
      <Button variant="outline" size="sm" aria-label={`${allowed ? "Stop X" : "Allow X"} for ${workspace.name}`} onClick={ask}>
        {allowed ? "Stop X" : "Allow X"}
      </Button>
      <ConfirmDialog
        key={key}
        {...dialog}
        title={allowed ? "Stop X posting" : "Allow X posting"}
        description={allowed ? `Stop ${workspace.name} from posting to X?` : `Let ${workspace.name} post to X?`}
        confirmLabel={allowed ? "Stop X posting" : "Allow X posting"}
        confirmVariant={allowed ? "destructive" : "default"}
        onConfirm={() => run(change)}
      >
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm text-pretty">
          {(allowed ? STOP : ALLOW).map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </ConfirmDialog>
    </>
  );
}
