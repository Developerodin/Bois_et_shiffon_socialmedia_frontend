/** The server counts unread up to 100; past 99 the badge says so instead of a number it doesn't know. */
const CAP = 100;

/** A badge's text: null (no badge) at 0, "99+" at the server's cap. */
export function badgeLabel(count: number): string | null {
  if (count <= 0) return null;
  return count >= CAP ? "99+" : String(count);
}
