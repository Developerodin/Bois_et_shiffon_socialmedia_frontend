"use client";

import { useEffect, useRef } from "react";
import { useLg } from "@/lib/media-query";

/**
 * The turned-wood shapes rolling under the example morning (rolling-solids.ts). Decoration only: Three.js and GSAP are
 * fetched once the browser is idle, on wide screens with WebGL; otherwise, or if anything fails, the space stays empty.
 */
export function LoginScene({ className }: { className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const wide = useLg();

  useEffect(() => {
    if (!wide) return;
    let live = true;
    let stop: (() => void) | undefined;
    const start = () => {
      const canvas = document.createElement("canvas");
      // Asked for here, not by Three.js: without WebGL it would log an error, after a download for nothing.
      const gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
      if (!gl) return;
      import("./rolling-solids").then((m) => { if (live) stop = m.rollingSolids(box.current!, canvas, gl); }).catch(() => {});
    };
    // Safari has no requestIdleCallback.
    const idle = typeof window.requestIdleCallback === "function";
    const id = idle ? window.requestIdleCallback(start) : window.setTimeout(start, 500);
    return () => {
      live = false;
      if (idle) window.cancelIdleCallback(id);
      else window.clearTimeout(id);
      stop?.();
    };
  }, [wide]);

  return <div ref={box} aria-hidden="true" className={className} />;
}
