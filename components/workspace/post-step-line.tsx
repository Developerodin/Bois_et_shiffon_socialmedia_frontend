import { Check, ChevronRight } from "lucide-react";
import { postStepLine, STEP_TONE } from "@/lib/agent-workflow";
import { TONE_DOT } from "@/lib/status";
import { cn } from "@/lib/utils";

const SAID = { done: ", done", now: ", now", next: ", to come" } as const;

/**
 * At the top of an opened post: its steps from idea to approval with the one it is at, then where it is in Track's own
 * words (`note`: what it waits for or what went wrong, stepNote). The steps wrap, so a phone never scrolls sideways.
 */
export function PostStepLine({ post, note }: { post: Parameters<typeof postStepLine>[0]; note: string | null }) {
  const { steps, step, words } = postStepLine(post);
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      {steps.length > 0 && (
        <ol aria-label="Where this post is" className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          {steps.map((s, i) => (
            <li key={s.key} aria-current={s.state === "now" ? "step" : undefined} className={cn("flex items-center gap-1", s.state === "now" ? "font-semibold" : "text-muted-foreground")}>
              {i > 0 && <ChevronRight aria-hidden className="size-3 shrink-0 text-muted-foreground" />}
              {s.state === "done" && <Check aria-hidden className="size-3 shrink-0" />}
              <span>{s.label}<span className="sr-only">{SAID[s.state]}</span></span>
            </li>
          ))}
        </ol>
      )}
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", TONE_DOT[step ? STEP_TONE[step] : "muted"])} />
        <span className="font-medium">{words}</span>
        {note && <span className="text-muted-foreground">{note}</span>}
      </p>
    </div>
  );
}
