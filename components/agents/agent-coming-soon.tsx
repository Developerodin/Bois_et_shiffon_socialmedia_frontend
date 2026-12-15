import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { Button } from "@/components/ui/button";
import { AgentMark } from "@/components/agents/agent-mark";
import { BackLink } from "@/components/shell/coming-soon";
import type { AgentKey } from "@/lib/nav";

/**
 * The page of an agent with nowhere to open yet: who it is, what it will do, and where you will ask it. The ask box is a
 * picture of the one to come: always disabled, no form, and nothing here reads or sends anything.
 */
export function AgentComingSoon({ agent, name, role, blurb }: { agent: AgentKey; name: string; role?: string; blurb: string }) {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <BackLink href="/" label="Back to Overview" />
      <div className="flex items-center gap-4">
        <AgentMark agent={agent} size="lg" />
        <PageHeader show title={name}>{role}</PageHeader>
      </div>
      <PageSection id="agent-soon" title={`What ${name} will do`} description={`${blurb} Its work will appear here for your approval.`}>
        <div className="flex flex-col rounded-control border border-control bg-card">
          <textarea disabled rows={2} aria-label={`Ask ${name}`} aria-describedby="agent-soon-why" placeholder={`Ask ${name}…`} className="block min-h-14 w-full resize-none rounded-t-control bg-transparent px-3.5 pt-3 pb-1 text-base placeholder:text-muted-foreground disabled:cursor-not-allowed sm:text-sm" />
          <div className="flex items-center justify-between gap-3 px-3.5 pb-2.5">
            <p id="agent-soon-why" className="text-meta text-muted-foreground">Arrives in a later release</p>
            <Button type="button" size="lg" disabled aria-describedby="agent-soon-why" className="shrink-0 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100">
              Ask
            </Button>
          </div>
        </div>
      </PageSection>
    </div>
  );
}
