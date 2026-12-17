/** The Overview board's arrangement as data, apart from the board itself so its loading skeleton stays light. */
export type Column<Id extends string> = { id: string; size: number; panels: Id[] };
/** `heights`: each expanded panel's share of its column's height (flex-grow), 1 when missing. */
export type Layout<Id extends string> = { columns: Column<Id>[]; collapsed: Id[]; heights?: Partial<Record<Id, number>> };
export type Preset<Id extends string> = { name: string; description: string; layout: Layout<Id> };

let seq = 0;
export const colId = () => `c${Date.now().toString(36)}${seq++}`;

export function sanitize<Id extends string>(raw: unknown, ids: Id[], fallback: Layout<Id>): Layout<Id> {
  const l = raw as Layout<Id> | null;
  if (!l || !Array.isArray(l.columns)) return fallback;
  const seen = new Set<Id>();
  const columns = l.columns
    .map((c) => ({ id: String(c.id ?? colId()), size: Number(c.size) > 0 ? Number(c.size) : 1, panels: (c.panels ?? []).filter((p) => ids.includes(p) && !seen.has(p) && seen.add(p)) }))
    .filter((c) => c.panels.length);
  // Saved before panel heights existed, or a bad weight (not a number, or too small to be a real share): missing, so 1.
  const heights = Object.fromEntries(Object.entries(l.heights ?? {}).filter(([p, w]) => ids.includes(p as Id) && typeof w === "number" && w >= 0.05 && Number.isFinite(w))) as Layout<Id>["heights"];
  return columns.length ? { columns, collapsed: (l.collapsed ?? []).filter((p) => ids.includes(p)), heights } : fallback;
}
