import Image from "next/image";
import type { AgentKey } from "@/lib/nav";
import { cn } from "@/lib/utils";

/** An agent's mark as the sidebar draws it: 36 px in a row, 48 px ("lg") heading a page. Decorative: the name stands beside it. */
export function AgentMark({ agent, size = "md", className }: { agent: AgentKey; size?: "md" | "lg"; className?: string }) {
  const px = size === "lg" ? 48 : 36;
  return (
    <span className={cn("block shrink-0 overflow-hidden rounded-inset bg-muted", size === "lg" ? "size-12" : "size-9", className)}>
      <Image src={`/agents/${agent}.svg`} alt="" width={px} height={px} draggable={false} className="size-full" />
    </span>
  );
}
