import Link from "next/link";
import { LOG_KEPT_DAYS, type ActivitySort, type LogKind, type TrendMetric, type WorkspaceSort } from "@/shared";
import type { ResponsiveTableHead, ResponsiveTableStep } from "@/components/ui/responsive-table";

/**
 * The console's words that are known before its data: titles, column heads, choices. Each page and its skeleton
 * (admin-skeletons.tsx) read them here. No "use client": the pages are drawn on the server.
 */

type TableWords = { head: ResponsiveTableHead[]; numeric?: number[] } & ({ wide?: boolean; at?: never } | { at: ResponsiveTableStep; wide?: never });
const tables = <K extends string>(t: Record<K, TableWords>) => t;

export const TABLES = tables({
  top: { head: ["Workspace", "Plan", "Users", "AI calls", "Our cost", "Last active"], numeric: [2, 3, 4, 5] },
  people: { wide: true, head: ["Person", "Workspaces", "Project roles", "Account", "Last sign-in", "Joined"], numeric: [2] },
  activity: { wide: true, head: ["Person", "Workspace", "Last active", "Page visits", "Actions", "Agent tasks", "Spend"], numeric: [3, 4, 5, 6] },
  timeline: { wide: true, head: ["When", "What", "Detail", "Workspace", "Project", "Cost"], numeric: [5] },
  workspaces: { wide: true, head: ["Workspace", "Plan", "Projects", "People", "Credits", "AI calls (30 days)", "Spend (30 days)", "Last activity"], numeric: [2, 3, 4, 5, 6, 7] },
  // Its row needs about 64 rem with its two buttons on two lines (measured): on a 1280 px laptop (about 59) they were
  // cut off, so cards there. A workspace name with a 12-letter word needs up to 1 rem more, which
  // the last cell's padding takes; a much longer word would cut the buttons again just above 64 rem.
  plans: { at: "@5xl", head: ["Workspace", "Plan", "Status", "Period", "Credits added", "Credits used", "Credits left", "X posting", { label: "Change", srOnly: true }], numeric: [4, 5, 6, 8] },
  members: { head: ["Person", "Workspace role", "Project roles", "Account", "Joined"] },
  projects: { head: ["Project", "Status", "People with a project role", "Created"] },
  roles: { head: ["Role", "Applies to", "People", "Permissions"], numeric: [2] },
});

/** A log's columns. `platform`: rows from every workspace, so there is a Workspace column. */
export function logColumns(kind: LogKind, platform = false): TableWords {
  const ws = platform ? ["Workspace"] : [];
  switch (kind) {
    case "audit": return { wide: platform, head: ["When", "Who", "Action", "On", ...ws, "Project"] };
    case "runs": return { wide: true, head: ["When", "Agent", ...ws, "Project", "Started by", "Status", "Took", "Error"], numeric: [platform ? 6 : 5] };
    case "events": return { head: ["When", "Agent", ...ws, "Project", "Level", "Message"] };
    case "jobs": return { wide: true, head: ["Created", "Job", ...ws, "Project", "Status", "Tries", "Last change", "Error"], numeric: [platform ? 5 : 4] };
    case "email": return { wide: true, head: ["Created", "To", "About", "Status", "Tries", "Sent", "Error"], numeric: [4] };
    default: return { wide: true, head: ["When", "Task", ...ws, "Model", "Status", "Checks", "Tokens", "Time", "Cost"], numeric: platform ? [6, 7, 8] : [5, 6, 7] };
  }
}

/** `kept`: how long its rows stay, in words. */
export const LOG_KINDS: { value: LogKind; label: string; about: string; kept?: string }[] = [
  { value: "audit", label: "Audit", about: "Who did what: sign-ins, member and role changes, approvals, publishing, admin visits." },
  { value: "runs", label: "Agent runs", about: "Every agent run, who or what started it, and how it ended." },
  { value: "events", label: "Agent log", about: "The lines agents write as they work (the Agent Log people see in the app).", kept: `Kept ${LOG_KEPT_DAYS.events} days.` },
  { value: "calls", label: "AI calls", about: "Every AI call: task, tier and model, cost, speed, and whether the answer passed every check." },
  { value: "jobs", label: "Jobs", about: "Work done in the background: syncs, posts going out, videos, mail.", kept: `Finished jobs are kept ${LOG_KEPT_DAYS.jobs} days; jobs that gave up are never deleted.` },
  { value: "email", label: "E-mail", about: "Every e-mail the app sends: to whom, what kind and whether it went. Never what it says.", kept: `Kept ${LOG_KEPT_DAYS.email} days. A sent digest keeps no address, so searching for one doesn’t find it.` },
];
export const LOG_KEPT = "Kept for good.";

export const TRENDS: Record<TrendMetric, { label: string; title: string; unit: string; about: string; empty: string }> = {
  ai: { label: "AI usage", title: "AI usage per day", unit: "AI calls", about: "AI calls each day.", empty: "No AI calls in this period." },
  active: { label: "Active users", title: "Active users per day", unit: "active users", about: "People who opened a page each day, platform admins left out.", empty: "No one opened a page in this period." },
  workspaces: { label: "Workspaces", title: "Workspaces at the end of each day", unit: "workspaces", about: "Workspaces at the end of each day.", empty: "No workspaces in this period." },
};

export const SORT_ACTIVITY: { value: ActivitySort; label: string }[] = [
  { value: "active", label: "Last active" },
  { value: "visits", label: "Visits" },
  { value: "actions", label: "Actions" },
  { value: "tasks", label: "Agent tasks" },
  { value: "spend", label: "Spend" },
];
export const SORT_WORKSPACES: { value: WorkspaceSort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "spend", label: "Spend" },
  { value: "active", label: "Last active" },
  { value: "name", label: "Name" },
  { value: "plan", label: "Plan" },
];
export const REQUEST_VIEWS = [{ value: "open", label: "Open" }, { value: "resolved", label: "Resolved" }];
export const SPEND_VIEWS = [{ value: "", label: "Spend" }, { value: "credits", label: "Credits" }];
export const TEST_RUNS = [{ value: "", label: "Customers only" }, { value: "1", label: "With test runs" }];

/** The figures' names, per page. */
export const STATS = {
  overview: { workspaces: "Workspaces", users: "Users", calls: "AI calls" },
  person: { account: "Account", workspaces: "Workspaces", signIn: "Last sign-in", runs: "Agent runs started" },
  personActivity: { ai: "AI spend", api: "Other paid APIs" },
  workspace: { people: "People", projects: "Projects", spend: "Spend, last 30 days", calls: "AI calls, last 30 days" },
  spend: { spend: "Spend", calls: "AI calls", api: "Other paid API calls", cached: "Input read from cache" },
  credits: { used: "Credits used", added: "Credits added", uses: "Charges" },
};
/** No payments are recorded, so this figure is the same before and after the data. */
export const REVENUE = { label: "Platform revenue", value: "Not available yet", muted: true, hint: "No payments recorded" };

/** Platform health's rows. Here and not beside the skeleton: the server can't read a constant from a "use client" file. */
export const HEALTH_LIST = "-mt-3 divide-y divide-border";

/** A card's or section's id, title and line. */
export const SECTIONS = {
  top: { id: "top", title: "Top workspaces", description: "The five that cost us most in this period." },
  recent: { id: "activity", title: "Recent activity", description: "The newest entries in the audit log, whatever the dates above." },
  health: { id: "health", title: "Platform health" },
  personWorkspaces: { id: "workspaces", title: "Workspaces and what they can do", description: "Their role in each workspace and project, and every permission it gives them there, with the role that grants it." },
  plans: {
    id: "plans",
    title: "Workspaces with a plan",
    description: <>Every workspace that has or had one. To give a workspace its first plan, or to allow X posting for one that isn’t listed here, open it from <Link href="/admin/workspaces" className="underline underline-offset-4 hover:text-foreground">Workspaces</Link>.</>,
  },
  workspaceTrend: { id: "trend", title: "Spend per day, last 30 days", description: "AI calls plus other paid APIs. Hover a day for the split." },
  latest: { id: "activity", title: "Latest activity" },
  runs: { id: "runs", title: "Recent agent runs" },
  members: { id: "members", title: "Members", description: "Each person’s workspace role and their project roles. Open a name for everything they belong to across the platform." },
  roles: { id: "roles", title: "Roles", description: "Built-in and custom roles, how many people hold each, and what it allows. Hover a permission for its meaning." },
  tiers: { id: "ai-tiers", title: "Tiers", description: "Which model each kind of task uses. A change reaches all workspaces within a minute." },
  models: { id: "ai-models", title: "Models and prices", description: "What each model costs, in USD per 1M tokens. A new price counts for new calls within a minute; past usage keeps its recorded cost." },
  rates: {
    id: "currency-rates",
    title: "Currency rates",
    description: "1 euro in each currency. The ads report converts each day at the latest rate set on or before it; days before a currency's first rate stay in that currency.",
  },
};
/** The projects' line; who reaches all of them is said after it once known. */
export const PROJECTS_ABOUT = "Brands in this workspace and the people given a role on each.";
export const spendAbout = (platform: boolean, tests: boolean) => `${platform ? (tests ? "Customers and test runs. " : "Customers only. ") : ""}AI calls plus other paid APIs, at list price; hover a day for the split.`;
export const CREDITS_ABOUT = "Refunded charges are left out. A workspace with unlimited credits is charged nothing, so it adds charges but no credits, and its failed runs count as charges too.";

const SHARE = "The bars show each row’s share of AI spend.";
export const BREAKDOWNS = {
  workspace: { id: "by-workspace", title: "By workspace", description: SHARE, head: ["Workspace", "AI calls", "AI spend"], numeric: [1, 2] },
  project: { id: "by-project", title: "By project", description: SHARE, head: ["Project", "AI calls", "AI spend"], numeric: [1, 2] },
  tier: { id: "by-tier", title: "By tier", head: ["Tier", "AI calls", "AI spend"], numeric: [1, 2] },
  api: { id: "by-api", title: "Other paid APIs", head: ["API", "Calls", "Spend"], numeric: [1, 2] },
  reason: { id: "by-reason", title: "What credits were used on", head: ["Used on", "Charges", "Credits used"], numeric: [1, 2] },
  source: { id: "by-source", title: "Where credits came from", head: ["Source", "Credits added"], numeric: [1] },
};

/** One workspace's tabs; the counts come with its data. */
export const workspaceTabs = (base: string, counts?: { members: number; brands: number; roles: number }) => [
  { href: base, label: "Overview" },
  { href: `${base}/people`, label: "People", count: counts?.members },
  { href: `${base}/projects`, label: "Projects", count: counts?.brands },
  { href: `${base}/roles`, label: "Roles", count: counts?.roles },
  { href: `${base}/spend`, label: "Usage & Spend" },
  { href: `${base}/logs`, label: "Logs" },
];
