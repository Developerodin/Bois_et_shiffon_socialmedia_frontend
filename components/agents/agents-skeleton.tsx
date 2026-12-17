import { TerminalBar } from "@/components/agents/agent-log";
import { Badge, Line } from "@/components/settings/settings-skeletons";
import { Card } from "@/components/ui/card";
import { Bar, LoadingArea } from "@/components/ui/skeleton";

export const AGENT_GRID = "grid gap-4 sm:grid-cols-2 xl:grid-cols-3";

/** How many agents the server lists today, so the log below doesn't jump when they arrive. */
const TILES = 11;

/** The agents' cards, as AgentTile draws them. */
export function AgentTilesLoading() {
  return (
    <LoadingArea label="Loading agents" className={AGENT_GRID}>
      {Array.from({ length: TILES }, (_, i) => (
        <Card key={i} className="flex h-full flex-col gap-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <p className="text-card-title"><Bar className="inline-block h-4 w-24" /></p>
            <Badge w="w-16" />
          </div>
          <div className="flex-1">
            <Line w="w-full" />
            <Line w="w-2/3" />
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
            <Bar className="w-32" />
            <Bar className="h-8 w-24 rounded-control pointer-coarse:h-11" />
          </div>
        </Card>
      ))}
    </LoadingArea>
  );
}

/** The route's: the cards over the log's empty window. The page's own log says itself that it is connecting. */
export function AgentsLoading() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <AgentTilesLoading />
      <div aria-hidden="true" className="flex flex-col gap-4">
        <p className="font-display text-2xl font-medium tracking-tight">Agent Log</p>
        <div className="overflow-hidden rounded-card border border-border bg-terminal text-terminal-foreground">
          <TerminalBar />
          <div className="h-[22rem]" />
        </div>
      </div>
    </div>
  );
}
