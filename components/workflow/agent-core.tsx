"use client";

import { CalendarDays, Compass, FileText, PenLine, ShieldCheck, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { CORE_MOTIF, type CoreState } from "@/lib/agent-core";
import type { WorkflowStage } from "@/shared";

/** The agents' icons, as on the agents strip (agent-workflow-strip.tsx's ICON). Kept here: importing that file would
 * make a cycle (it imports the workflow panel). */
const ICON: Record<WorkflowStage, LucideIcon> = { scout: Compass, planner: CalendarDays, brief: FileText, creator: PenLine, quality: ShieldCheck };

/** Each agent's small motif in the ring band. Drawn in its final, visible state; the loops only run while running. */
function Motif({ agent }: { agent: WorkflowStage }) {
  switch (CORE_MOTIF[agent]) {
    case "sparkles":
      return (
        <g className="core-motif">
          <path className="core-twinkle" style={{ animationDelay: "0.4s" }} d="M26 22 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2z" />
          <path className="core-twinkle" style={{ animationDelay: "2.1s", animationDuration: "5.3s" }} d="M64 60 l0.9 2.1 2.1 0.9 -2.1 0.9 -0.9 2.1 -0.9 -2.1 -2.1 -0.9 2.1 -0.9z" />
          <path className="core-twinkle" style={{ animationDelay: "3.3s", animationDuration: "6.1s" }} d="M63 24 l0.7 1.6 1.6 0.7 -1.6 0.7 -0.7 1.6 -0.7 -1.6 -1.6 -0.7 1.6 -0.7z" />
        </g>
      );
    case "nodes":
      return (
        <g className="core-motif">
          <path className="core-path" d="M24 58 L34 66 L54 66 L64 58" fill="none" strokeWidth="1" />
          {[[24, 58], [34, 66], [54, 66], [64, 58]].map(([x, y], i) => (
            <circle key={i} className="core-node" style={{ animationDelay: `${i * 0.45}s` }} cx={x} cy={y} r="1.8" />
          ))}
        </g>
      );
    case "lines":
      return (
        <g className="core-motif">
          {[0, 1, 2].map((i) => (
            <rect key={i} className="core-type" style={{ animationDelay: `${i * 0.6}s` }} x="34" y={58 + i * 4} width={i === 2 ? 12 : 20} height="1.6" rx="0.8" />
          ))}
        </g>
      );
    case "blocks":
      return (
        <g className="core-motif">
          <rect className="core-swap-a" x="32" y="59" width="8" height="6" rx="1.2" />
          <rect className="core-swap-b" x="48" y="61" width="8" height="2" rx="1" />
        </g>
      );
    case "scan":
      return (
        <g className="core-motif">
          <rect className="core-scan" x="26" y="43.5" width="36" height="1" rx="0.5" />
          <path className="core-tick" d="M60 62 l2.5 2.5 l5 -5.5" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
  }
}

/**
 * The workflow dialog's AI core: the agent's icon in two rings. Running: the outer ring turns slowly, two particles
 * orbit, the disc breathes, rare sparkles, and the agent's own motif (CORE_MOTIF). Every other state is still:
 * waiting a calm amber ring, done a check drawn in once, attention or failed their mark, cancelled and idle muted.
 * Decorative (aria-hidden): the headline and the stage labels carry the state in words. Under reduced motion nothing
 * moves (globals.css).
 */
export function AgentCore({ agent, state }: { agent: WorkflowStage; state: CoreState }) {
  const Icon = ICON[agent];
  const running = state === "running";
  // Loops pause while the tab is hidden; the dialog's unmount stops them when it closes.
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (!running) return;
    const sync = () => setHidden(document.visibilityState === "hidden");
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [running]);
  return (
    <span aria-hidden data-state={state} data-paused={running && hidden ? "" : undefined} className="agent-core relative flex size-[88px] shrink-0 items-center justify-center">
      <span className="core-disc absolute inset-[10px] rounded-full bg-muted" />
      <svg viewBox="0 0 88 88" className="absolute inset-0 size-full">
        <circle className="core-ring-inner" cx="44" cy="44" r="30" fill="none" strokeWidth="1" />
        <g className="core-ring-outer">
          <circle cx="44" cy="44" r="40" fill="none" strokeWidth="1" strokeDasharray={running ? "3 5" : undefined} strokeLinecap="round" />
        </g>
        {running && (
          <>
            <g className="core-orbit">
              <circle cx="44" cy="4" r="1.8" />
              <circle cx="44" cy="84" r="1.2" opacity="0.6" />
            </g>
            <g className="core-orbit core-orbit-slow">
              <circle cx="14" cy="44" r="1.2" opacity="0.5" />
            </g>
            <path className="core-twinkle core-twinkle-rare" d="M76 16 l0.8 1.9 1.9 0.8 -1.9 0.8 -0.8 1.9 -0.8 -1.9 -1.9 -0.8 1.9 -0.8z" />
            <Motif agent={agent} />
          </>
        )}
        {state === "done" && <path className="core-check" d="M34 45 l7 7 l13 -15" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" pathLength={1} />}
      </svg>
      {state !== "done" && (
        <span className="core-icon relative">
          <Icon className="size-6" strokeWidth={1.75} />
          {state === "attention" && <span className="core-mark absolute -right-2 -bottom-2 flex size-4 items-center justify-center rounded-full bg-warning text-[10px] font-bold leading-none text-white">!</span>}
          {state === "failed" && <span className="core-mark absolute -right-2 -bottom-2 flex size-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold leading-none text-white">×</span>}
        </span>
      )}
    </span>
  );
}
