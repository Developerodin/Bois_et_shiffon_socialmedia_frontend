/**
 * The Growth reports page's views and how they are grouped: a Reports | Analytics switch, then Google, Meta, Posts and
 * Sales (owner, 2026-12-11). One view is open at a time and its key is the whole address (?tab=), so the older links
 * (?tab=search, posts, sales) still land on the same numbers. ?tab=ads was both ad platforms together and is now Meta's,
 * except with a Google campaign open (viewOf). No React: checked without rendering.
 */
export type ReportView = "reports" | "website" | "search" | "google-ads" | "ads" | "facebook" | "instagram" | "threads" | "posts" | "sales";
export type ViewGroup = { key: string; label: string; views: readonly ReportView[] };

export const VIEW_LABEL: Record<ReportView, string> = {
  reports: "SEO & GEO", website: "Website", search: "Search", "google-ads": "Google Ads", ads: "Meta Ads", facebook: "Facebook", instagram: "Instagram", threads: "Threads", posts: "Posts", sales: "Sales",
};
export const GROUPS: readonly ViewGroup[] = [
  { key: "google", label: "Google", views: ["website", "search", "google-ads"] },
  { key: "meta", label: "Meta", views: ["ads", "facebook", "instagram", "threads"] },
  { key: "posts", label: "Posts", views: ["posts"] },
  { key: "sales", label: "Sales", views: ["sales"] },
];
/** Whether the Sales view is on the page: hidden by the owner on 2026-12-14, so Pulse's slot stays coming soon. */
export const SALES_VIEW_SHOWN = false;
/** Meta's own channel panels: they carry their own period (Meta keeps 30 days at most), so the page's dates are hidden. */
export const CHANNEL_VIEWS = ["facebook", "instagram", "threads"] as const;
export const isChannelView = (v: ReportView): v is (typeof CHANNEL_VIEWS)[number] => (CHANNEL_VIEWS as readonly string[]).includes(v);

/** The views a person may open, in page order: each needs its flag and its read permission (the server checks the permission again). */
export function viewsFor(has: { data: boolean; sales: boolean; ads: boolean }): ReportView[] {
  const open: Partial<Record<ReportView, boolean>> = {
    website: has.data, search: has.data, posts: has.data, facebook: has.data, instagram: has.data, threads: has.data, ads: has.ads, "google-ads": has.ads, sales: has.sales,
  };
  return ["reports", ...GROUPS.flatMap((g) => g.views.filter((v) => open[v]))];
}

/** The view a ?tab= asks for; an older ads link to a Google campaign (?campaign=GOOGLE.…) opens Google Ads. */
export const viewOf = (params: { get(name: string): string | null }) =>
  params.get("tab") === "ads" && params.get("campaign")?.startsWith("GOOGLE.") ? "google-ads" : params.get("tab");

/** The groups with at least one open view, each with only its open ones. */
export const groupsOf = (views: readonly ReportView[]): ViewGroup[] =>
  GROUPS.map((g) => ({ ...g, views: g.views.filter((v) => views.includes(v)) })).filter((g) => g.views.length > 0);
