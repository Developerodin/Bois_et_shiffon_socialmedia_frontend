import { isConnectFailure, problemText } from "@/shared";

/** sessionStorage key holding the page a Connect started from, so the provider's redirect can send you back there. */
export const CONNECT_RETURN_KEY = "connect-return";

/**
 * The OAuth callback always lands on Settings. If Connect was pressed on the Connections page, go back to it.
 * Only that one exact path is honoured (never an arbitrary stored value), and an empty value (another tab, private
 * mode, storage blocked) means stay where the callback landed.
 * Ceiling: a per-tab sessionStorage hint; a server-side return URL on the OAuth state would survive a new tab.
 */
export function connectReturnPath(stored: string | null): "/connections" | null {
  return stored === "/connections" ? "/connections" : null;
}

/**
 * The banner for the callback's one-time URL params (/connections and Settings). `connectProblem` is an id, said in our
 * own words and only when known; `connectError` (a sentence) is what a server without it sends.
 */
export function connectNotice(q: Record<string, string | undefined>): { kind: "ok" | "error"; text: string; names?: string[] } | null {
  if (q.connected) return { kind: "ok", text: `Connected ${q.connected}.`, names: q.connected.split(", ") };
  const text = (isConnectFailure(q.connectProblem) && problemText(q.connectProblem, "The platform")) || q.connectError
    // A reason this version doesn't know, with no words beside it.
    || (q.connectProblem ? "Nothing was connected. Press Connect to try again." : null);
  return text ? { kind: "error", text } : null;
}
