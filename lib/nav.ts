/** The workspace route table: one list the sidebar, the top bar's breadcrumb and the panel read. */

import type { WebFeature } from "@/lib/features";
import { CONNECTIONS_READ } from "@/shared";

export type AgentKey = "pace" | "spark" | "beat" | "wave" | "echo" | "hum" | "surge" | "drift";

export type NavEntry = {
  id: string;
  label: string;
  href: string;
  /** "page": titled by navFor but listed nowhere (its link is elsewhere, e.g. an agent slot). */
  group: "main" | "create" | "customers" | "agent" | "more" | "page";
  role?: string;
  soon?: boolean;
  blurb?: string;
  /** Shown only while this flag is on for the workspace. */
  feature?: WebFeature;
  /** Shown only to roles holding one of these permissions on the business (the page and its API check it too). */
  perm?: readonly string[];
  /** The assistant is a drawer, not a docked column, on this page: it needs the full width. */
  undocksAssistant?: true;
};

const TASKS_READ = ["tasks.read"] as const;
/** Who can open /crm (plan 2026-11-27-crm, Decision 17): either key; each tab on the page checks its own. */
const CRM_KEYS = ["crm.manage", "inbox.read"] as const;
/** A workspace permission: Settings' Members tab works with no business picked. */
const MEMBERS_READ = ["members.read"] as const;
/** The Performance report (/ads) and Pace's slot: the ads flag and ads.read. */
const ADS_READ = ["ads.read"] as const;

export const NAV: readonly NavEntry[] = [
  { id: "overview", label: "Overview", href: "/", group: "main" },
  // Off the sidebar (owner, 2026-12-14): Business context and Products are linked from the Overview, Connections from Settings.
  { id: "context", label: "Business context", href: "/context", group: "page", perm: ["agents.read"] },
  { id: "products", label: "Products", href: "/products", group: "page" },
  { id: "connections", label: "Connections", href: "/connections", group: "page", perm: CONNECTIONS_READ },
  { id: "automations", label: "Automations", href: "/automations", group: "main", feature: "automations" },
  // One page (/tasks) under three names: the area comes from the query, which navFor ignores, so /tasks reads as the first.
  // Its own link is the Beat slot (agentEntries); this entry only gives the page its title. Not "more": the account
  // menu lists those without checking flags.
  { id: "tasks", label: "Projects & tasks", href: "/tasks", group: "page", feature: "tasks", perm: TASKS_READ },
  // Its link is on the tasks page; the sidebar highlights Beat's slot on it.
  { id: "projects", label: "Projects", href: "/projects", group: "page", feature: "tasks", perm: TASKS_READ },
  // Linked from the Overview's "This week".
  { id: "digest", label: "Weekly digest", href: "/digest", group: "page", feature: "digest" },
  // Website and Performance tasks: areas of Beat's tasks page (its Area switch), off the sidebar.
  { id: "website", label: "Website", href: "/tasks?area=website&view=open", group: "page", feature: "tasks", perm: TASKS_READ },
  { id: "blog", label: "Blog", href: "/blog", group: "main", feature: "blog" },
  { id: "seo", label: "Performance tasks", href: "/tasks?area=seo&view=open", group: "page", feature: "tasks", perm: TASKS_READ },

  { id: "library", label: "Brand & photos", href: "/library", group: "create", feature: "library" },
  { id: "photoshoot", label: "Photoshoot", href: "/photoshoot", group: "create", feature: "photoshoot" },
  { id: "reels", label: "Reels", href: "/reels", group: "create", feature: "reels", undocksAssistant: true },
  { id: "studio", label: "Studio", href: "/studio", group: "create", feature: "stories" },

  { id: "inbox", label: "Inbox", href: "/inbox", group: "customers", feature: "inbox", perm: ["inbox.read"] },
  { id: "reviews", label: "Reviews", href: "/reviews", group: "customers", feature: "reviews", perm: ["inbox.read"] },
  // Its link is Spark's slot (agentEntries). Either key opens it: Follow-ups need inbox.read, the other tabs crm.manage.
  { id: "crm", label: "Sales & CRM", href: "/crm", group: "page", feature: "crm", perm: CRM_KEYS },
  // Its link is Drift's slot; this entry gives the page its title (the page wins the tie with Drift's href). The page
  // and its API need brand.read. Drift's slot itself carries no perm, so agentEntries always lists it.
  { id: "competitors", label: "Competitors", href: "/competitors", group: "page", perm: ["brand.read"] },
  // Opened from the calendar's Channels button; this entry gives the page its title.
  { id: "social", label: "Social & Content", href: "/social", group: "page", perm: ["brand.read"] },
  // Google Ads and Meta Ads. Its link is Pace's slot; this entry gives the page its title.
  { id: "ads", label: "Performance report", href: "/ads", group: "page", feature: "ads", perm: ADS_READ },

  // In the owner's order (2026-12-14). Pace is the only slot with a flag and a perm: agentEntries leaves it out without them.
  { id: "pace", label: "Pace", href: "/ads", group: "agent", role: "Performance report", feature: "ads", perm: ADS_READ },
  // Links to the full calendar (owner, 2026-12-15), whose Channels button opens Social & Content; the "calendar" entry titles
  // it (the page wins the tie with Wave's href). No perm: agentEntries checks none for it (as for Drift); the page shows a no-access state without brand.read.
  { id: "wave", label: "Wave", href: "/calendar", group: "agent", role: "Content calendar" },
  { id: "beat", label: "Beat", href: "/agents/beat", group: "agent", role: "Projects & team", soon: true, blurb: "Beat will plan projects, hand out tasks and keep the team’s work moving." },
  { id: "surge", label: "Surge", href: "/performance", group: "agent", role: "Growth report" },
  { id: "drift", label: "Drift", href: "/competitors", group: "agent", role: "Competitors" },
  { id: "spark", label: "Spark", href: "/agents/spark", group: "agent", role: "Sales & CRM", soon: true, blurb: "Spark will keep customers, quotes and follow-ups together." },
  // Echo has no web inbox yet; it points at Connections until one exists.
  { id: "echo", label: "Echo", href: "/settings?tab=connections", group: "agent", role: "Communication", soon: true },
  { id: "hum", label: "Hum", href: "/agents/hum", group: "agent", role: "Admin & access", soon: true, blurb: "Hum will look after who can see and do what in this workspace." },

  // Off the account menu (owner, 2026-12-14): Wave and Surge link to them; these entries give the pages their titles.
  // The page and the posts list it reads need brand.read.
  { id: "calendar", label: "Content calendar", href: "/calendar", group: "page", perm: ["brand.read"] },
  { id: "performance", label: "Growth reports", href: "/performance", group: "page" },
  { id: "agent-log", label: "Agent log", href: "/agents", group: "more" },
  { id: "settings", label: "Settings", href: "/settings", group: "more" },

];

/**
 * Which sidebar agent each backend agent's work shows under (owner, 2026-12-14). Every backend agent the Overview lists
 * needs a line here; one without shows under its own name alone.
 */
export const AGENT_PERSONA: Readonly<Record<string, AgentKey>> = {
  research: "wave",
  scout: "wave",
  planner: "wave",
  brief: "wave",
  creator: "wave",
  quality: "wave",
  seo: "surge",
  geo: "surge",
  analyst: "surge",
  competitors: "drift",
};

/** The sidebar's name for a backend agent ("Wave" for scout), or null for one AGENT_PERSONA doesn't know. */
export function personaLabel(agentKey: string): string | null {
  const id = Object.hasOwn(AGENT_PERSONA, agentKey) ? AGENT_PERSONA[agentKey] : null;
  return NAV.find((e) => e.group === "agent" && e.id === id)?.label ?? null;
}

type SidebarGroup = { id: "main" | "create" | "customers"; label: string | null; entries: NavEntry[] };

/** Whether an entry shows: its flag is on and the role holds one of its perms (no `perms` given: no perm filter). */
const shownTo = (enabled: readonly WebFeature[], perms?: readonly string[]) => (e: NavEntry) =>
  (!e.feature || enabled.includes(e.feature)) && (!e.perm || !perms || e.perm.some((p) => perms.includes(p)));

/**
 * The sidebar's lists: the main one, then Create and Customers, each only when one of its entries is enabled.
 * `perms`: the role's permissions on the business; entries needing one it lacks are left out (none given: no filter).
 */
export function sidebarGroups(enabled: readonly WebFeature[], perms?: readonly string[]): SidebarGroup[] {
  const shown = shownTo(enabled, perms);
  const groups: SidebarGroup[] = [
    { id: "main", label: null, entries: NAV.filter((e) => e.group === "main" && shown(e)) },
    { id: "create", label: "Create", entries: NAV.filter((e) => e.group === "create" && shown(e)) },
    { id: "customers", label: "Customers", entries: NAV.filter((e) => e.group === "customers" && shown(e)) },
  ];
  return groups.filter((g) => g.id === "main" || g.entries.length > 0);
}

/**
 * The agents as the sidebar lists them. Pace is listed only with its flag and perm (the ads flag and ads.read); every
 * other agent is always listed. A slot opens a real page instead of its coming-soon one when:
 * - Beat ("Projects & team"): the tasks flag and tasks.read, to Projects & tasks.
 * - Spark ("Sales & CRM"): the crm flag and crm.manage or inbox.read (who can open /crm), to /crm.
 * - Hum ("Admin & access"): members.read in the workspace (`workspacePerms`), to Settings' Members tab.
 * Echo stays coming soon: there is no web inbox page yet.
 * `perms`: the role's permissions on the business. Either list undefined: no filter (as in sidebarGroups), so with
 * `workspacePerms` undefined Hum is live.
 */
export function agentEntries(enabled: readonly WebFeature[], perms?: readonly string[], workspacePerms?: readonly string[]): NavEntry[] {
  const holds = (keys: readonly string[], list = perms) => !list || keys.some((p) => list.includes(p));
  const overrides: Record<string, Partial<NavEntry> | undefined> = {
    beat: enabled.includes("tasks") && holds(TASKS_READ) ? { role: "Projects & tasks", href: "/tasks" } : undefined,
    spark: enabled.includes("crm") && holds(CRM_KEYS) ? { href: "/crm" } : undefined,
    hum: holds(MEMBERS_READ, workspacePerms) ? { href: "/settings?tab=members" } : undefined,
  };
  return NAV.filter((e) => e.group === "agent" && shownTo(enabled, perms)(e)).map((e) => (overrides[e.id] ? { ...e, ...overrides[e.id], soon: false } : e));
}

/**
 * The sidebar entry a URL belongs to. Agents that point at a page or a tab are selected by where you are;
 * Hum (a tab of a page) only while `live` (ids of agents not coming soon) holds it.
 */
export function activeIdFor(pathname: string, search: { get(name: string): string | null }, live: ReadonlySet<string>): string | null {
  if (pathname === "/ads") return "pace";
  if (pathname === "/performance") return "surge";
  if (pathname === "/settings" && search.get("tab") === "members" && live.has("hum")) return "hum";
  if (pathname === "/tasks" || pathname === "/projects" || pathname.startsWith("/projects/")) return "beat";
  if (pathname === "/crm" || pathname.startsWith("/crm/")) return "spark";
  if (pathname === "/competitors" || pathname.startsWith("/competitors/")) return "drift";
  if (pathname === "/calendar" || pathname === "/social") return "wave";
  return navFor(pathname).activeId;
}

const hrefPath = (href: string) => href.split(/[?#]/)[0] || "/";

/** Agents share paths with pages (Surge and Growth reports), so on a tie the page wins. */
const rank = (e: NavEntry) => (e.group === "agent" ? 0 : 1);

/**
 * The entry a pathname belongs to: the longest href path that is the pathname or a parent of it, on whole segments.
 * "/" matches only itself. The query is ignored.
 */
export function navEntryFor(pathname: string): NavEntry | null {
  const path = pathname.split(/[?#]/)[0] || "/";
  let best: NavEntry | null = null;
  let bestLen = -1;
  for (const e of NAV) {
    const p = hrefPath(e.href);
    const hit = p === "/" ? path === "/" : path === p || path.startsWith(`${p}/`);
    if (!hit) continue;
    if (p.length > bestLen || (p.length === bestLen && best && rank(e) > rank(best))) {
      best = e;
      bestLen = p.length;
    }
  }
  return best;
}

/** Whether the assistant sits as a column beside the page (from 1280 px up); false where the page needs the width. */
export function assistantDocks(pathname: string): boolean {
  return !navEntryFor(pathname)?.undocksAssistant;
}

/** The title for a pathname. Unknown paths read as the Overview. */
export function navFor(pathname: string): { activeId: string | null; title: string } {
  const path = pathname.split(/[?#]/)[0] || "/";
  const best = navEntryFor(pathname);
  // /agents/<anything> that isn't an agent is no page: don't call it the Agent log.
  if (best?.id === "agent-log" && path !== "/agents" && path !== "/agents/")
    return { activeId: null, title: "Page not found" };
  if (!best) return { activeId: null, title: "Overview" };
  return { activeId: best.id, title: best.label };
}
