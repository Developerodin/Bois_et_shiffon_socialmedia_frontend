/**
 * A combobox listbox's active option after a key (ArrowDown/Up wrap, Home, End); -1 is none (the search box alone).
 * null: a key the list doesn't handle.
 */
export function nextActive(key: string, active: number, length: number): number | null {
  if (!length) return key === "ArrowDown" || key === "ArrowUp" || key === "Home" || key === "End" ? -1 : null;
  if (key === "ArrowDown") return active < 0 || active >= length - 1 ? 0 : active + 1;
  if (key === "ArrowUp") return active <= 0 ? length - 1 : active - 1;
  if (key === "Home") return 0;
  if (key === "End") return length - 1;
  return null;
}
