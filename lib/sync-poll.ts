/**
 * When a screen that follows a product sync next asks for its status (the Products board, Connections): every 4 s,
 * every 30 s after 3 minutes (the site reader's daily chain can run for half an hour), and never after 60 minutes or
 * once the UTC day has changed (null: stop).
 */
export function pollDelay(startedAt: number, now: number): number | null {
  if (now - startedAt > 3_600_000 || new Date(now).toISOString().slice(0, 10) !== new Date(startedAt).toISOString().slice(0, 10)) return null;
  return now - startedAt > 180_000 ? 30_000 : 4000;
}
