"use client";

import { useRef, useState } from "react";
import { rememberFocus } from "@/components/settings/return-focus";

/**
 * A console action behind a ConfirmDialog. Each `ask()` opens a fresh one (`key`), so a refusal never shows in the next.
 * While `run` is under way it can't be closed: a failure that came after would be seen by nobody. At most that lasts the
 * request's own timeout. Kept out of ConfirmDialog, which the customers' screens use too.
 */
export function useAsk() {
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(0);
  const busy = useRef(false);
  const restoreFocus = useRef<ReturnType<typeof rememberFocus> | null>(null);
  return {
    ask() {
      restoreFocus.current = rememberFocus("content");
      setAsked((n) => n + 1);
      setOpen(true);
    },
    async run(action: () => Promise<void>) {
      busy.current = true;
      try {
        await action();
      } finally {
        busy.current = false;
      }
    },
    key: asked,
    dialog: {
      open,
      onOpenChange: (next: boolean) => {
        if (next || !busy.current) setOpen(next);
      },
      onCloseAutoFocus: () => void restoreFocus.current?.(),
    },
  };
}
