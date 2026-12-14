"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type Assistant = {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** The docked column put away (owner 2026-12-14): the page takes the width, a floating button brings it back. */
  hidden: boolean;
  setHidden: (hidden: boolean) => void;
  /** A reply ended while the chat wasn't shown: the floating button carries a dot until it is shown again. */
  unread: boolean;
  setUnread: (unread: boolean) => void;
};

/** The floating button's id: hiding the column or closing the drawer moves focus to it. */
export const ASSISTANT_FAB_ID = "assistant-fab";
/** The panel's id: the floating button's aria-controls, and where it finds the composer to focus. */
export const ASSISTANT_PANEL_ID = "assistant-panel";
/**
 * A cookie, so the shell layout reads it on the server and the first paint is already right (no column sliding out on
 * load). Per browser, not per account: a layout preference, like the sidebar's collapse.
 */
export const HIDDEN_COOKIE = "bc.assistant.hidden";

const Ctx = createContext<Assistant | null>(null);

/**
 * Whether the assistant drawer is open (below 1280 px, or on a page that doesn't dock it), and whether the docked column
 * is hidden. The floating button and the panel share it; mount it above both. `initialHidden` is the cookie, read by
 * app/(shell)/layout.tsx.
 */
export function AssistantProvider({ children, initialHidden = false }: { children: ReactNode; initialHidden?: boolean }) {
  const [open, setOpen] = useState(false);
  const [hidden, setHiddenState] = useState(initialHidden);
  const [unread, setUnread] = useState(false);
  const setHidden = useCallback((h: boolean) => {
    setHiddenState(h);
    // A year; cleared by showing the column again. Blocked cookies: the choice holds until reload.
    document.cookie = h ? `${HIDDEN_COOKIE}=1; path=/; max-age=31536000; SameSite=Lax` : `${HIDDEN_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
  }, []);
  return <Ctx.Provider value={{ open, setOpen, hidden, setHidden, unread, setUnread }}>{children}</Ctx.Provider>;
}

export function useAssistant(): Assistant {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAssistant needs an AssistantProvider above it.");
  return v;
}
