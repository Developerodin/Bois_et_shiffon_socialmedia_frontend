"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/components/settings/api";
import { toast } from "@/components/ui/toast";

/** `saving`: the request is still out (the item takes no second change until it answers). `read`: the list has it now. */
type Instant<V> = { value: V; saving: boolean; read?: boolean };

/**
 * Small, reversible changes shown at once, by item id, over the server's data (the task list's owner picker, shared).
 * `run` shows `value`, sends `save`, and:
 * - saved: keeps the value until `read` resolves (the list read again after the change), so a poll that was already on
 *   its way with the old state never puts it back for a moment. Without `read` the caller already has the new data;
 * - refused or offline: puts back what showed before, for that item only, and rethrows so the caller says why where it
 *   always does. When the person has left that view, a toast says it instead.
 * Never for what can't be taken back or must be true before it is said: approving, publishing, spending, roles, deleting.
 */
export function useInstant<V>() {
  const all = useRef<ReadonlyMap<string, Instant<V>>>(new Map());
  const [shown, setShown] = useState(all.current);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => void (gone.current = true);
  }, []);

  const run = useCallback(async <T>(id: string, value: V, save: () => Promise<T>, read?: () => Promise<unknown>): Promise<T> => {
    /** `next` in this item's place, unless a newer change took it. */
    const put = (from: Instant<V> | undefined, next: Instant<V> | null) => {
      if (all.current.get(id) !== from) return;
      const m = new Map(all.current);
      if (next) m.set(id, next);
      else m.delete(id);
      all.current = m;
      setShown(m);
    };
    const before = all.current.get(id);
    // Callers lock the item meanwhile; a second change here could be answered before the first.
    if (before?.saving) throw new Error("Your last change is still being saved. Try again in a moment.");
    const out: Instant<V> = { value, saving: true };
    put(before, out);
    try {
      const r = await save();
      const saved: Instant<V> = { value, saving: false };
      put(out, read ? saved : null);
      if (read) void read().catch(() => undefined).then(() => {
        saved.read = true;
        put(saved, null);
      });
      return r;
    } catch (e) {
      // Back to an earlier change that is saved but not read yet, else to the server's data.
      put(out, before && !before.read ? before : null);
      if (gone.current) toast({ tone: "warning", title: "Your last change wasn’t saved", detail: errorMessage(e) });
      throw e;
    }
  }, []);
  return { shown, run };
}
