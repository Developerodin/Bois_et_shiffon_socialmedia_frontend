"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";

/**
 * A choice remembered per browser in localStorage (a view, a width, an order, a layout). The value starts as `initial`
 * and the saved one is read after mount, so the server render and the first client render agree (before the first paint,
 * so the initial one never flashes); `loaded` turns true then. `parse` turns the stored string (null: nothing saved) into a value and owns its own checks; a `parse` that
 * throws, or storage that is blocked, leaves `initial`. Read again when `key` changes.
 *
 * - `pick(v)`: set and save (`serialize`, String by default). A blocked or full storage keeps the choice for this
 *   visit only.
 * - `set(v | prev => v)`: set without saving (a drag in progress, a view a link opened for this visit).
 * - `sync`: an event name. Another instance's `pick` dispatches it (same tab), and the `storage` event (other tabs),
 *   so every instance reads the saved value again.
 *
 * Ceiling: localStorage only (per browser, not per person); a choice that should follow the person is a user setting.
 */
export function useStoredChoice<T>(key: string, parse: (raw: string | null) => T, initial: T, opts: { serialize?: (v: T) => string; sync?: string } = {}) {
  const [value, setValue] = useState<T>(initial);
  const [loaded, setLoaded] = useState(false);
  // The latest callbacks, so a caller's inline functions neither re-read nor change `pick`.
  const latest = useRef({ parse, initial, ...opts });
  latest.current = { parse, initial, ...opts };
  useLayoutEffect(() => {
    const read = (first: boolean) => {
      try {
        setValue(latest.current.parse(localStorage.getItem(key)));
      } catch {
        // storage blocked or a corrupt value: the initial value on the first read, else keep what is shown
        if (first) setValue(latest.current.initial);
      }
    };
    read(true);
    setLoaded(true);
    const sync = latest.current.sync;
    if (!sync) return;
    const again = () => read(false);
    window.addEventListener(sync, again);
    window.addEventListener("storage", again);
    return () => {
      window.removeEventListener(sync, again);
      window.removeEventListener("storage", again);
    };
  }, [key]);
  const pick = useCallback(
    (v: T) => {
      setValue(v);
      const { serialize = String, sync } = latest.current;
      try {
        localStorage.setItem(key, serialize(v));
        if (sync) window.dispatchEvent(new Event(sync));
      } catch {
        // ignore
      }
    },
    [key],
  );
  return { value, set: setValue, pick, loaded };
}
