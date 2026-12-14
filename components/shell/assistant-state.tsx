"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

type Assistant = {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** The docked column put away (owner 2026-12-14): the page takes the width, a floating button brings it back. */
  hidden: boolean;
  setHidden: (hidden: boolean) => void;
};

/** The floating button's id: hiding the column or closing the drawer moves focus to it. */
export const ASSISTANT_FAB_ID = "assistant-fab";
/** Per browser, not per account: a layout preference, like the sidebar's collapse. */
const HIDDEN_KEY = "bc.assistant.hidden";

const Ctx = createContext<Assistant | null>(null);

/**
 * Whether the assistant drawer is open (below 1280 px, or on a page that doesn't dock it), and whether the docked column
 * is hidden. The floating button and the panel share it; mount it above the panel.
 */
export function AssistantProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [hidden, setHiddenState] = useState(false);
  // Read after mount, so the server render and the first client render agree (the column shows, then hides if asked).
  useEffect(() => {
    try {
      if (localStorage.getItem(HIDDEN_KEY) === "1") setHiddenState(true);
    } catch {
      // Storage refused (private mode): the column just shows.
    }
  }, []);
  const setHidden = useCallback((h: boolean) => {
    setHiddenState(h);
    try {
      if (h) localStorage.setItem(HIDDEN_KEY, "1");
      else localStorage.removeItem(HIDDEN_KEY);
    } catch {
      // Not remembered; the choice still holds until reload.
    }
  }, []);
  return <Ctx.Provider value={{ open, setOpen, hidden, setHidden }}>{children}</Ctx.Provider>;
}

export function useAssistant(): Assistant {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAssistant needs an AssistantProvider above it.");
  return v;
}
