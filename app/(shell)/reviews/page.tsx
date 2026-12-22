import { Star } from "lucide-react";
import { ReplyQueue } from "@/components/reviews/reply-queue";
import { ReplySettingsPanel } from "@/components/reviews/reply-settings";
import { ReviewsBoard } from "@/components/reviews/reviews-board";
import { featureAccess } from "@/components/shell/feature-access";
import { PageHeader } from "@/components/ui/page-header";
import { navFor } from "@/lib/nav";

export const metadata = { title: navFor("/reviews").title };

/**
 * Customers > Reviews (flag `reviews`, inbox.read): the Google Business Profile's reviews, read live. Replying needs
 * publish.execute and the AI draft content.create; the server checks each key again. On top, the app's reply queue
 * (approve, edit, skip: publish.execute); at the bottom, Reply settings (changes: workspace.manage).
 */
export default async function ReviewsRoute({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const access = await featureAccess({
    feature: "reviews",
    path: "/reviews",
    icon: Star,
    noBusiness: "Reviews belong to a business. Create or pick one from the sidebar, then its Google reviews show here.",
    noRead: "Your role can't see this business's reviews. Ask a workspace admin for the inbox permission.",
    perm: "inbox.read",
  });
  if (access.gate) return access.gate;
  const q = await searchParams;
  const review = typeof q.review === "string" && q.review.length <= 300 ? q.review : null;
  const can = (key: string) => access.perms.has(key);
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={navFor("/reviews").title} />
      <ReplyQueue key={`q-${access.brandId}`} w={access.workspaceId} b={access.brandId} canAct={can("publish.execute")} />
      <ReviewsBoard
        key={access.brandId}
        w={access.workspaceId}
        b={access.brandId}
        canReply={can("publish.execute")}
        canDraft={can("content.create")}
        canManage={can("integrations.manage")}
        highlight={review}
      />
      <ReplySettingsPanel key={`s-${access.brandId}`} w={access.workspaceId} b={access.brandId} canEdit={can("workspace.manage")} />
    </div>
  );
}
