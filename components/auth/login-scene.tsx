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
      // The last option refuses a WebGL drawn by the processor: too slow for a decoration.
      const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, failIfMajorPerformanceCaveat: true });
      if (!gl) return;
      const drop = () => gl.getExtension("WEBGL_lose_context")?.loseContext();
      import("./rolling-solids").then((m) => { if (live) stop = m.rollingSolids(box.current!, canvas, gl); else drop(); }).catch(drop);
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
