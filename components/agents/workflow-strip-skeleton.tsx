import { Control, Line } from "@/components/settings/settings-skeletons";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { ANALYST_STAGE, CHAIN_STAGES } from "@/lib/agent-workflow";

/** Where AgentWorkflowStrip remembers open or closed, so its place can be as tall. */
export const STRIP_COLLAPSED_KEY = "agent-strip.collapsed.v1";

const wide = "hidden @min-[34rem]/wf:block";

/** AgentWorkflowStrip's place until the agents are read. */
export function WorkflowStripSkeleton({ collapsed }: { collapsed: boolean }) {
  return (
    <LoadingArea label="Loading the content workflow" className="@container/wf min-w-0 rounded-card border border-card-line bg-card">
      <div className="flex min-h-11 items-center gap-3 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Content workflow</p>
          <Line w="w-56" h="h-4" />
        </div>
        <Line w="w-24" h="h-4" />
      </div>
      {collapsed ? null : (
        <div className="flex flex-col gap-3 border-t border-border p-3">
          <div><Line w="w-64" h="h-4" /><Line w="w-40" h="h-4" /></div>
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3 @min-[34rem]/wf:flex-row @min-[34rem]/wf:items-center">
            <div className="min-w-0 flex-1">
              <Line w="w-20" h="h-4" />
              <Line w="w-56" />
              <div className={wide}><Line w="w-80" h="h-4" /></div>
            </div>
            <Control className="h-8 w-28 self-start" w="w-16" />
          </div>
          <div className="grid grid-cols-1 gap-1.5 @min-[34rem]/wf:grid-cols-3 @min-[34rem]/wf:gap-3 @min-[48rem]/wf:grid-cols-5 @min-[48rem]/wf:gap-4">
            {CHAIN_STAGES.map((s) => (
              <div key={s.key} className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-xs @min-[34rem]/wf:flex-col @min-[34rem]/wf:items-stretch @min-[34rem]/wf:gap-1.5 @min-[34rem]/wf:p-2.5">
                <span className="min-w-0 flex-1 truncate font-medium">{s.label}</span>
                <Line w="w-16" h="h-4" />
                <div className={wide}><Line w="w-20" h="h-4" /></div>
                <Line w="w-16" h="h-4 @min-[34rem]/wf:h-[23px]" />
                <div className={wide}><Line w="w-24" h="h-4" /></div>
              </div>
            ))}
          </div>
          <div className={wide}><Line w="w-full" h="h-4" /></div>
          <div className="flex min-h-13 items-center gap-3 rounded-lg border border-dashed border-border px-2.5 text-xs @min-[34rem]/wf:min-h-[58px]">
            <span className="font-medium">{ANALYST_STAGE.label}</span>
            <Bar className="w-24" />
          </div>
        </div>
      )}
    </LoadingArea>
  );
}
