"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, settingsApi } from "@/components/settings/api";
import { rememberFocus } from "@/components/settings/return-focus";
import { ConfirmDialog } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { AdminPersonAction } from "@/shared";

type Person = { id: string; name: string | null; email: string };
type Copy = { button: string; title: string; text: string; confirm: string; danger?: boolean; done: { title: string; detail: string } };

const COPY: Record<AdminPersonAction, (who: string, email: string) => Copy> = {
  suspend: (who) => ({
    button: "Suspend",
    title: `Suspend ${who}?`,
    text: "They are signed out everywhere, on the web and the phone app, and can’t sign in until you reactivate them. A password link they haven’t used stops working. Nothing they made is deleted.",
    confirm: "Suspend",
    danger: true,
    done: { title: `${who} is suspended`, detail: "They are signed out and can’t sign in until you reactivate them." },
  }),
  reactivate: (who) => ({
    button: "Reactivate",
    title: `Reactivate ${who}?`,
    text: "They can sign in again, the way they did before, with the workspaces and roles they have now.",
    confirm: "Reactivate",
    done: { title: `${who} can sign in again`, detail: "They sign in the way they did before." },
  }),
  "password-reset": (who, email) => ({
    button: "Send password link",
    title: `Send ${who} a password link?`,
    text: `We e-mail ${email} a link to choose a new password. It works for 1 hour and replaces any earlier link. Their current password keeps working until they choose a new one.`,
    confirm: "Send link",
    done: { title: "Password link on its way", detail: `To ${email}. It works for 1 hour.` },
  }),
};

/** What suspending leaves behind: workspaces with nobody active in charge. */
const ownerless = (n: number) => (n === 1 ? "1 workspace will have no active owner. Its scheduled work keeps running." : `${n.toLocaleString("en")} workspaces will have no active owner. Their scheduled work keeps running.`);

/** The buttons for what can be done to an account (`actions`, worked out by the server), each behind a question. */
export function PersonActions({ person, actions, soleOwnerOf }: { person: Person; actions: AdminPersonAction[]; soleOwnerOf: number }) {
  const router = useRouter();
  const [asking, setAsking] = useState<AdminPersonAction | null>(null);
  const [open, setOpen] = useState(false);
  const restoreFocus = useRef<ReturnType<typeof rememberFocus> | null>(null);
  const copy = (a: AdminPersonAction) => COPY[a](person.name ?? person.email, person.email);
  const shown = asking && copy(asking);

  async function act(action: AdminPersonAction) {
    try {
      await settingsApi.personAction(person.id, action);
    } catch (e) {
      // Refused for what the account is now: the buttons behind the dialog may be out of date.
      if (e instanceof ApiError && e.status === 409) router.refresh();
      throw e;
    }
    toast({ ...copy(action).done, tone: "success" });
    router.refresh();
  }

  return (
    <div className="flex flex-wrap gap-2">
      {actions.map((a) => (
        <Button
          // Suspend turns into Reactivate in place, so the button that had focus is still there afterwards.
          key={a === "password-reset" ? a : "status"}
          variant="outline"
          className="pointer-coarse:min-h-11"
          onClick={() => {
            restoreFocus.current = rememberFocus("content");
            setAsking(a);
            setOpen(true);
          }}
        >
          {copy(a).button}
        </Button>
      ))}
      {asking && shown ? (
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          title={shown.title}
          description={
            <>
              {shown.text}
              {asking === "suspend" && soleOwnerOf > 0 ? <strong className="mt-3 block font-medium text-foreground">{ownerless(soleOwnerOf)}</strong> : null}
            </>
          }
          confirmLabel={shown.confirm}
          confirmVariant={shown.danger ? "destructive" : "default"}
          onConfirm={() => act(asking)}
          onCloseAutoFocus={() => restoreFocus.current?.()}
        />
      ) : null}
    </div>
  );
}
