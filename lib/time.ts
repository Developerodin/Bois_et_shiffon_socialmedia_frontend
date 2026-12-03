/**
 * "16 Nov, 14:00" in the viewer's locale: a day and a time, for anything that is due. Always 24-hour (h23), as the
 * calendar's times (calendar-month's shortTime) and the logs are, whatever the locale's own clock.
 */
export const dayTime = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "16:04" today, else dayTime ("25 Nov, 16:04"), in the viewer's locale, 24-hour. `now` decides what "today" is. */
export function clockTime(iso: string, now = Date.now()) {
  const d = new Date(iso);
  return d.toDateString() === new Date(now).toDateString() ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : dayTime(iso);
}

/** Now as a datetime-local value (local time, minutes), for an input's `min` so a past time can't be picked. */
export const nowLocalInput = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/** "just now", "12 min ago", "3 h ago", "2 d ago"; null for no time. `at` is an ISO string or epoch ms. */
export function timeAgo(at: string | number | null | undefined, now = Date.now()) {
  if (at == null || at === "") return null;
  const m = Math.round((now - new Date(at).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}

/** "18 Nov 2026" in the viewer's locale: a day, for when something was made. */
export const dayDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Seconds as a clock: 7 is "0:07", 90 is "1:30". */
export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
