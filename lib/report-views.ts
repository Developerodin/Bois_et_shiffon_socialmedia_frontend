/**
 * The Growth reports page's views and how they are grouped: a Reports | Analytics switch, then Google and Meta (owner,
 * 2026-12-11; Posts and Sales hidden 2026-12-14, see HIDDEN_VIEWS). Google Ads and Meta Ads moved to the Performance
 * report (/ads, adsViewsFor) on 2026-12-14. One view is open at a time and its key is the whole address (?tab=).
 * ?tab=ads was both ad platforms together and is now Meta's, except with a Google campaign open (viewOf). No React:
 * checked without rendering.
 */
export type ReportView = "reports" | "website" | "search" | "ai" | "business-profile" | "google-ads" | "ads" | "facebook" | "instagram" | "threads" | "posts" | "sales";
export type ViewGroup = { key: string; label: string; views: readonly ReportView[] };

export const VIEW_LABEL: Record<ReportView, string> = {
  reports: "SEO & GEO", website: "Analytics", search: "Search", ai: "AI", "business-profile": "Business Profile", "google-ads": "Google Ads", ads: "Meta Ads", facebook: "Facebook", instagram: "Instagram", threads: "Threads", posts: "Posts", sales: "Sales",
};
/** Hidden 2026-12-14 by owner; take a view out of this list to show it again (its component and tab key stay). */
export const HIDDEN_VIEWS: readonly ReportView[] = ["posts", "sales"];
/** The Overview's Sales link shows only while the Sales view is shown. */
export const SALES_VIEW_SHOWN = !HIDDEN_VIEWS.includes("sales");
const ALL_GROUPS: readonly ViewGroup[] = [
  { key: "google", label: "Google", views: ["website", "search", "ai", "business-profile"] },
  { key: "meta", label: "Meta", views: ["facebook", "instagram", "threads"] },
  { key: "posts", label: "Posts", views: ["posts"] },
  { key: "sales", label: "Sales", views: ["sales"] },
];
export const GROUPS: readonly ViewGroup[] = ALL_GROUPS.map((g) => ({ ...g, views: g.views.filter((v) => !HIDDEN_VIEWS.includes(v)) })).filter((g) => g.views.length > 0);
/** Meta's own channel panels: they carry their own period (Meta keeps 30 days at most), so the page's dates are hidden. */
export const CHANNEL_VIEWS = ["facebook", "instagram", "threads"] as const;
export const isChannelView = (v: ReportView): v is (typeof CHANNEL_VIEWS)[number] => (CHANNEL_VIEWS as readonly string[]).includes(v);

/**
 * The Growth reports views a person may open, in page order: each needs its flag and its read permission (the server
 * checks the permission again). Business Profile also needs the `reviews` flag (off by default, on with Google's access).
 */
export function viewsFor(has: { data: boolean; sales: boolean; reviews?: boolean }): ReportView[] {
  const open: Partial<Record<ReportView, boolean>> = {
    website: has.data, search: has.data, ai: has.data, "business-profile": has.data && !!has.reviews, posts: has.data, facebook: has.data, instagram: has.data, threads: has.data, sales: has.sales,
  };
  return ["reports", ...GROUPS.flatMap((g) => g.views.filter((v) => open[v]))];
}

/** The Performance report's views: Google Ads then Meta Ads, with the ads flag and ads.read; none without. */
export const adsViewsFor = (has: { ads: boolean }): ReportView[] => (has.ads ? ["google-ads", "ads"] : []);

/** The view a ?tab= asks for; an older ads link to a Google campaign (?campaign=GOOGLE.…) opens Google Ads. */
export const viewOf = (params: { get(name: string): string | null }) =>
  params.get("tab") === "ads" && params.get("campaign")?.startsWith("GOOGLE.") ? "google-ads" : params.get("tab");

/**
 * Where an old link to the ads views on Growth reports (/performance?tab=ads or google-ads) goes now: the Performance
 * report on the same tab (a Google campaign on ?tab=ads opens Google Ads, as viewOf does), every other param kept
 * (?campaign=, ?from&to). Null for any other tab: that link stays on Growth reports.
 */
export function adsRedirect(params: Record<string, string | string[] | undefined>): string | null {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) for (const x of [v].flat()) if (x !== undefined) q.append(k, x);
  const tab = viewOf(q);
  if (tab !== "ads" && tab !== "google-ads") return null;
  q.set("tab", tab);
  return `/ads?${q}`;
}

/** The groups with at least one open view, each with only its open ones. */
export const groupsOf = (views: readonly ReportView[]): ViewGroup[] =>
  GROUPS.map((g) => ({ ...g, views: g.views.filter((v) => views.includes(v)) })).filter((g) => g.views.length > 0);
