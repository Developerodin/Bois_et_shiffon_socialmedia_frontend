import type { ReactNode } from "react";
import { Bot, ChevronRight } from "lucide-react";
import { AgentMark } from "@/components/agents/agent-mark";
import { ListRow } from "@/components/ui/list-row";
import type { AgentKey } from "@/lib/nav";
import { cn } from "@/lib/utils";

type Props = {
  /** The sidebar agent whose mark the row shows; null draws a plain icon. */
  agent: AgentKey | null;
  /** The quiet line above the title: "Wave · Scout". */
  meta: string;
  title: string;
  /** The last run failed: the title is red. */
  failed?: boolean;
  /** Opens the agent. Without it the row is plain text (an agent still to come). */
  onOpen?: () => void;
  /** What the open button invites to: "Review" when there is a result, "Explore" before one. */
  cue?: "Review" | "Explore";
  /** Beside the open button, never inside it: the paid Run button, or a badge. */
  trailing?: ReactNode;
};

/** One agent in the Overview's Agents feed. A press on the row opens the agent; only `trailing` can start a run. */
export function FeedItem({ agent, meta, title, failed = false, onOpen, cue, trailing }: Props) {
  return (
    <ListRow
      onSelect={onOpen}
      leading={
        agent ? (
          <AgentMark agent={agent} />
        ) : (
          <span className="grid size-9 shrink-0 place-items-center rounded-inset bg-muted">
            <Bot className="size-4 text-muted-foreground" aria-hidden="true" />
          </span>
        )
      }
      trailing={trailing}
    >
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block text-meta text-muted-foreground">{meta}</span>
          {/* The comma keeps the two lines apart in the button's name. */}
          <span className="sr-only">, </span>
          <span className={cn("line-clamp-2 text-label-strong", failed ? "text-destructive" : "text-foreground")}>{title}</span>
        </span>
        {cue ? (
          // Gives way to the agent's name where the panel is narrow (the feed is an @container); the row opens it all the same.
          <span className="hidden shrink-0 items-center gap-0.5 text-sm font-medium @xs:flex">
            <span className="sr-only">, </span>
            <span>{cue}</span>
            <ChevronRight className="size-4" aria-hidden="true" />
          </span>
        ) : null}
      </span>
    </ListRow>
  );
}
