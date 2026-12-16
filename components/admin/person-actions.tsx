"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAsk } from "@/components/admin/use-ask";
import { settingsApi } from "@/components/settings/api";
import { ConfirmDialog } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { toast, type ToastInput } from "@/components/ui/toast";
import type { AdminPersonAction, AdminPersonActionResult } from "@/shared";

type Person = { id: string; name: string | null; email: string };
type Copy = { button: string; title: string; text: string; confirm: string; danger?: boolean; done: { title: string; detail: string } };

/** `who`: the name, or the e-mail without one. `account`: the name with its e-mail, as two people can share a name. */
const COPY: Record<AdminPersonAction, (p: { who: string; account: string; email: string }) => Copy> = {
  suspend: ({ who, account }) => ({
    button: "Suspend",
    title: `Suspend ${who}?`,
    text: `${account} is signed out everywhere, on the web and the phone app, and can’t sign in until you reactivate them. Phone notifications stop too. A password link they haven’t used stops working. Nothing they made is deleted.`,
    confirm: "Suspend",
    danger: true,
    done: { title: `${who} is suspended`, detail: "They are signed out and can’t sign in until you reactivate them." },
  }),
  reactivate: ({ who, account }) => ({
    button: "Reactivate",
    title: `Reactivate ${who}?`,
    text: `${account} can sign in again, the way they did before, with the workspaces and roles they have now. We e-mail them to say so.`,
    confirm: "Reactivate",
    done: { title: `${who} can sign in again`, detail: "They sign in the way they did before." }, // a server older than the e-mail
  }),
  "password-reset": ({ who, email }) => ({
    button: "Send password link",
    title: `Send ${who} a password link?`,
    text: `We e-mail ${email} a link to choose a new password. It works for 1 hour and replaces any earlier link. Their current password keeps working until they choose a new one.`,
    confirm: "Send link",
    done: { title: "Password link on its way", detail: `To ${email}. It works for 1 hour.` },
  }),
};

/** After reactivating: whether the e-mail that tells the person is on its way. */
const reactivated = (email: NonNullable<AdminPersonActionResult["email"]>, who: string, address: string): ToastInput =>
  email === "queued"
    ? { title: `${who} can sign in again`, detail: `We’re e-mailing ${address} to say so.`, tone: "success" }
    : { title: `${who} can sign in again, but the e-mail to ${address} couldn’t be sent.`, detail: "Tell them another way.", tone: "warning" };

/** What suspending leaves behind: workspaces with nobody active in charge. */
const ownerless = (n: number) => (n === 1 ? "1 workspace will have no active owner. Its scheduled work keeps running." : `${n.toLocaleString("en")} workspaces will have no active owner. Their scheduled work keeps running.`);

/** The buttons for what can be done to an account (`actions`, worked out by the server), each behind a question. */
export function PersonActions({ person, actions, soleOwnerOf }: { person: Person; actions: AdminPersonAction[]; soleOwnerOf: number }) {
  const router = useRouter();
  const [asking, setAsking] = useState<AdminPersonAction | null>(null);
  const { ask, run, key, dialog } = useAsk();
  const copy = (a: AdminPersonAction) => COPY[a]({ who: person.name ?? person.email, account: person.name ? `${person.name} (${person.email})` : person.email, email: person.email });
  const shown = asking && copy(asking);

  async function act(action: AdminPersonAction) {
    const { email } = await settingsApi.personAction(person.id, action);
    toast(email ? reactivated(email, person.name ?? person.email, person.email) : { ...copy(action).done, tone: "success" });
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
            setAsking(a);
            ask();
          }}
        >
          {copy(a).button}
        </Button>
      ))}
      {asking && shown ? (
        <ConfirmDialog
          key={key}
          {...dialog}
          title={shown.title}
          description={
            <>
              {shown.text}
              {asking === "suspend" && soleOwnerOf > 0 ? <strong className="mt-3 block font-medium text-foreground">{ownerless(soleOwnerOf)}</strong> : null}
            </>
          }
          confirmLabel={shown.confirm}
          confirmVariant={shown.danger ? "destructive" : "default"}
          onConfirm={() => run(() => act(asking))}
        />
      ) : null}
    </div>
  );
}
