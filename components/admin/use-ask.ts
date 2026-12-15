"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { rememberFocus } from "@/components/settings/return-focus";

/**
 * A console action behind a ConfirmDialog. Each `ask()` opens a fresh one (`key`), so a refusal never shows in the next.
 * While `run` is under way it can't be closed: a failure that came after would be seen by nobody. At most that lasts the
 * request's own timeout. After a failure the page is read again, since the change may have been saved and only its answer
 * lost; on closing, not before, because a list row that moves takes the dialog and its message with it. Kept out of ConfirmDialog, which the customers' screens use too.
 */
export function useAsk() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(0);
  const busy = useRef(false);
  const failed = useRef(false);
  const restoreFocus = useRef<ReturnType<typeof rememberFocus> | null>(null);
  return {
    ask() {
      restoreFocus.current = rememberFocus("content");
      setAsked((n) => n + 1);
      setOpen(true);
    },
    async run(action: () => Promise<void>) {
      busy.current = true;
      failed.current = true;
      try {
        await action();
        failed.current = false;
      } finally {
        busy.current = false;
      }
    },
    /** An answer is on its way: what was sent must stay on show. */
    sending: () => busy.current,
    key: asked,
    dialog: {
      open,
      onOpenChange: (next: boolean) => {
        if (busy.current && !next) return;
        setOpen(next);
        if (!next && failed.current) {
          failed.current = false;
          router.refresh();
        }
      },
      onCloseAutoFocus: () => void restoreFocus.current?.(),
    },
  };
}
