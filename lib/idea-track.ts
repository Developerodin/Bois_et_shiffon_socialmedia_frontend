import { POST_STEP_LABEL } from "@/lib/agent-workflow";
import { POST_STEPS, TRACK_REST, type PostStep, type TrackGroup } from "@/shared";

/**
 * The calendar's Track view in the address: `view=track` opens it (a link's, whatever view this browser keeps), and its
 * filters are tk_ parameters, so a filtered view can be shared, reloaded or gone back to. Days are the brand's.
 */
export type TrackFilter = { q?: string; step?: PostStep; from?: string; to?: string; idea?: string; page?: number };
const KEYS = ["q", "step", "from", "to", "idea", "page"] as const;

const isDay = (v: string | null): v is string => {
  if (!v || !/^20\d{2}-\d{2}-\d{2}$/.test(v)) return false;
  const at = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(v);
};

/** A hand-edited address never breaks the view: a value that means nothing is left out, and so is a `to` before `from`. */
export function trackFromSearch(search: URLSearchParams): TrackFilter {
  const get = (k: (typeof KEYS)[number]) => search.get(`tk_${k}`);
  const f: TrackFilter = {};
  const q = get("q")?.trim().slice(0, 120), step = get("step"), from = get("from"), to = get("to"), idea = get("idea"), page = Number(get("page"));
  if (q) f.q = q;
  if ((POST_STEPS as readonly (string | null)[]).includes(step)) f.step = step as PostStep;
  if (isDay(from)) f.from = from;
  if (isDay(to) && !(f.from && to < f.from)) f.to = to;
  if (idea && /^[A-Za-z0-9_-]{1,64}$/.test(idea)) f.idea = idea;
  if (Number.isInteger(page) && page > 1 && page <= 100_000) f.page = page;
  return f;
}

/** The query string with this filter and Track open (`null`: Track left), every other parameter kept. */
export function withTrack(search: string, f: TrackFilter | null): string {
  const q = new URLSearchParams(search);
  q.delete("view");
  for (const k of KEYS) q.delete(`tk_${k}`);
  if (f) {
    q.set("view", "track");
    for (const k of KEYS) if (f[k]) q.set(`tk_${k}`, String(f[k]));
  }
  return q.toString();
}

/** "Track this idea": the calendar's Track view on that idea alone. */
export const trackHref = (ideaId: string): string => `/calendar?${withTrack("", { idea: ideaId })}`;

/** Any filter but the page. */
export const trackNarrowed = (f: TrackFilter): boolean => !!(f.q || f.step || f.from || f.to || f.idea);

export function trackUrl(base: string, f: TrackFilter, rest: number): string {
  const q = new URLSearchParams();
  for (const k of KEYS) if (f[k]) q.set(k, String(f[k]));
  if (rest !== TRACK_REST) q.set("rest", String(rest));
  const s = q.toString();
  return `${base}/opportunities/track${s ? `?${s}` : ""}`;
}

/** `from` or `to` changed to a day ("" clears it); the other end follows, so the range never ends before it starts. */
export function withDay(f: TrackFilter, end: "from" | "to", day: string): TrackFilter {
  const next: TrackFilter = { ...f, [end]: day || undefined, page: undefined };
  if (next.from && next.to && next.from > next.to) next[end === "from" ? "to" : "from"] = day;
  return next;
}

const IN_A_LINE: Partial<Record<PostStep, (n: number) => string>> = { writing: () => "being written", check: () => "in the quality check", attention: (n) => (n === 1 ? "needs fixes" : "need fixes") };
/** "1 waiting for approval, 2 being written": how many posts are at each step, in the steps' order. */
export const stepsText = (steps: TrackGroup["steps"]): string =>
  POST_STEPS.flatMap((s) => {
    const n = steps[s];
    return n ? [`${n} ${IN_A_LINE[s]?.(n) ?? POST_STEP_LABEL[s].toLowerCase()}`] : [];
  }).join(", ");
