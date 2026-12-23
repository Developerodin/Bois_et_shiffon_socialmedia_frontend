"use client";

import { useEffect, useState } from "react";
import { Wifi, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { checkConnection } from "@/lib/net";
import { cn } from "@/lib/utils";

/** Seconds before each check for the connection; the last one repeats. */
const WAITS_S = [3, 5, 10, 20, 30];

/** The countdown to the next check, and Try now. Paused while the tab is hidden. A check that gets through ends the banner. */
function NextCheck() {
  const [failed, setFailed] = useState(0);
  // 0: checking.
  const [left, setLeft] = useState(WAITS_S[0]);
  const checking = left === 0;
  useEffect(() => {
    if (!checking) {
      const timer = setInterval(() => !document.hidden && setLeft((s) => Math.max(0, s - 1)), 1000);
      return () => clearInterval(timer);
    }
    const stop = new AbortController();
    void checkConnection(stop.signal).then((ok) => {
      if (ok || stop.signal.aborted) return;
      setFailed(failed + 1);
      setLeft(WAITS_S[Math.min(failed + 1, WAITS_S.length - 1)]);
    });
    return () => stop.abort();
  }, [checking, failed]);
  return (
    <div className="ml-auto flex items-center gap-3">
      <span className="whitespace-nowrap text-muted-foreground tabular-nums">{checking ? "Checking…" : `Trying again in ${left} s`}</span>
      <Button size="sm" variant="outline" onClick={() => setLeft(0)}>
        Try now
      </Button>
    </div>
  );
}

/**
 * Says when the browser loses its connection, and when it's back: by the browser's own event, or by a check from the
 * countdown (checkConnection). Pages that failed to load reload by themselves once it's back (lib/net.ts, useLoad);
 * anything being saved while offline shows its own error to try again.
 */
export function ConnectionBanner() {
  const [state, setState] = useState<"online" | "offline" | "back">("online");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // After a check got through, the browser's own event may still follow: it isn't a second "Back online."
    let lost = false;
    const off = () => {
      clearTimeout(timer);
      lost = true;
      setState("offline");
    };
    const on = () => {
      if (!lost) return;
      lost = false;
      setState("back");
      timer = setTimeout(() => setState("online"), 3000);
    };
    if (!navigator.onLine) off();
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("offline", off);
      window.removeEventListener("online", on);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(1rem+var(--unsaved-bar-h,0px))] max-lg:bottom-[calc(4.5rem+env(safe-area-inset-bottom)+var(--unsaved-bar-h,0px))] z-[100] flex justify-center px-4">
      <div className={cn(state !== "online" && "pointer-events-auto flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border bg-card px-4 py-2 text-sm text-foreground shadow-lg", state === "offline" ? "border-warning/40" : "border-success/40")}>
        {/* Only this line is announced: the countdown beside it changes every second. */}
        <p role="status" aria-live="polite" className="flex items-center gap-2">
          {state === "offline" ? (
            <>
              <WifiOff className="size-4 shrink-0 text-warning" aria-hidden="true" />
              You’re offline. Pages will load again when you’re back; save anything you change once you are.
            </>
          ) : state === "back" ? (
            <>
              <Wifi className="size-4 shrink-0 text-success" aria-hidden="true" />
              Back online.
            </>
          ) : null}
        </p>
        {state === "offline" && <NextCheck />}
      </div>
    </div>
  );
}
