/**
 * "just now", "12 min ago", "3 h ago", "2 d ago"; null for no time. `at` is an ISO string or epoch ms. short: without
 * " ago" ("2 d"), for a line that has to stay short.
 */
export function timeAgo(at: string | number | null | undefined, now = Date.now(), { short = false } = {}) {
  if (at == null || at === "") return null;
  const m = Math.round((now - new Date(at).getTime()) / 60000);
  const ago = short ? "" : " ago";
  return m < 1 ? "just now" : m < 60 ? `${m} min${ago}` : m < 1440 ? `${Math.round(m / 60)} h${ago}` : `${Math.round(m / 1440)} d${ago}`;
}

/** Seconds as a clock: 7 is "0:07", 90 is "1:30". */
export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
