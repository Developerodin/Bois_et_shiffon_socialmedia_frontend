import { notFound, redirect } from "next/navigation";
import { AgentComingSoon } from "@/components/agents/agent-coming-soon";
import type { Metadata } from "next";
import { NAV, type AgentKey } from "@/lib/nav";

export async function generateMetadata({ params }: { params: Promise<{ agent: string }> }): Promise<Metadata> {
  const { agent } = await params;
  return { title: NAV.find((e) => e.group === "agent" && e.id === agent)?.label ?? "Page not found" };
}

/** An agent's page. Agents with a Phase 1 destination go there; the rest say they are coming. */
export default async function AgentPage({ params }: { params: Promise<{ agent: string }> }) {
  const { agent } = await params;
  // Pulse (Finance) was removed on 2026-12-14 (owner): its old link opens the Overview instead of Page not found.
  if (agent === "pulse") redirect("/");
  const entry = NAV.find((e) => e.group === "agent" && e.id === agent);
  if (!entry) notFound();
  if (!entry.href.startsWith("/agents/")) redirect(entry.href);

  return (
    <AgentComingSoon
      agent={entry.id as AgentKey}
      name={entry.label}
      role={entry.role}
      blurb={entry.blurb}
    />
  );
}
