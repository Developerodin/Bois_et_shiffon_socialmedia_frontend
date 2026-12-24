import Link from "next/link";
import type { AlsoOnPost } from "@/components/workspace/post-review/review-state";
import { buttonVariants } from "@/components/ui/button";
import { CHANNEL_LABEL, channelIcon, STATUS_LABEL } from "@/lib/post-labels";
import { shortDay } from "@/lib/zoned-time";
import { cn } from "@/lib/utils";

/** "Also on" in the review panel and the edit page: the post's others on other channels, each a link with its day ("No date" without one) and where it stands. `zone`: the brand's, undefined while it is read. `onOpen`: opens it on this page on a plain click. */
export function AlsoOn({ posts, zone, href, onOpen }: { posts: readonly AlsoOnPost[]; zone: string | undefined; href: (id: string) => string; onOpen?: (id: string) => void }) {
  if (!posts.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">Also on</span>
      {posts.map((p) => {
        const Icon = channelIcon(p.channel);
        const day = p.scheduledFor ? zone && shortDay(p.scheduledFor, zone) : "No date";
        return (
          <Link key={p.id} href={href(p.id)} onClick={onOpen && ((e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); onOpen(p.id); })} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-auto min-h-8 whitespace-normal pointer-coarse:min-h-11")}>
            <Icon aria-hidden />
            {CHANNEL_LABEL[p.channel] ?? p.channel}
            <span className="font-normal text-muted-foreground">{[day, STATUS_LABEL[p.status] ?? p.status].filter(Boolean).join(" · ")}</span>
          </Link>
        );
      })}
    </div>
  );
}
