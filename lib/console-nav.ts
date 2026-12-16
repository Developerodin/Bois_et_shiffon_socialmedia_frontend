/** The platform admin console's sections: one list its sidebar and top bar read. Plain data, so server code can read it too. */

export type ConsoleNavEntry = {
  id: string;
  label: string;
  href: string;
  /** The id of the section this one is listed under. */
  under?: string;
};

export const CONSOLE_NAV: readonly ConsoleNavEntry[] = [
  { id: "overview", label: "Overview", href: "/admin" },
  { id: "workspaces", label: "Workspaces", href: "/admin/workspaces" },
  { id: "people", label: "People", href: "/admin/people" },
  { id: "requests", label: "Requests", href: "/admin/requests" },
  { id: "plans", label: "Plans & Billing", href: "/admin/plans" },
  { id: "spend", label: "Usage & Spend", href: "/admin/spend" },
  { id: "rates", label: "Currency rates", href: "/admin/rates", under: "spend" },
  { id: "activity", label: "Activity", href: "/admin/activity" },
  { id: "logs", label: "Logs", href: "/admin/logs" },
  { id: "models", label: "AI Models", href: "/admin/models" },
];

/** The section a path belongs to (the query is ignored), or null outside them. The Overview is only its own page. */
export function consoleNavFor(href: string): ConsoleNavEntry | null {
  const path = href.split(/[?#]/)[0];
  return CONSOLE_NAV.find((e) => path === e.href || (e.id !== "overview" && path.startsWith(`${e.href}/`))) ?? null;
}
