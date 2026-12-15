import { AgentMark } from "@/components/agents/agent-mark";
import { NAV, type AgentKey } from "@/lib/nav";

/**
 * Whose work a drawer holds: the agent's mark, its name and what it does. `role`: when the sidebar words it differently
 * (agentEntries). `fromContext`: the agent itself wrote this from the business context; never for a person's work.
 */
export function AgentHeader({ agent, role, fromContext = false }: { agent: AgentKey; role?: string; fromContext?: boolean }) {
  const entry = NAV.find((e) => e.group === "agent" && e.id === agent)!;
  return (
    <div className="flex items-center gap-3">
      <AgentMark agent={agent} />
      <div className="min-w-0">
        <h2 className="text-page text-foreground">{entry.label}</h2>
        <p className="text-meta text-muted-foreground">{role ?? entry.role}{fromContext ? " · Working from your shared business context" : ""}</p>
      </div>
    </div>
  );
}
