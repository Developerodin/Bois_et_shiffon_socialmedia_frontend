import { Suspense } from "react";
import { CalendarDays } from "lucide-react";
import { CalendarLoading } from "@/components/calendar/calendar-skeletons";
import { featureAccess } from "@/components/shell/feature-access";
import { PostPreviewPage } from "@/components/workspace/post-preview/preview-page";
import { navFor } from "@/lib/nav";
import { getShell } from "@/lib/server-fetch";

export const metadata = { title: `Preview post · ${navFor("/calendar").title}` };

/**
 * The Post Preview (flag `posteditor`, with the full-page editor): the post as its platform will show it, for one
 * version (`?v=`, else the latest) or the editor's unsaved draft (`?draft=`), with `?account=` and `?device=`. Read only:
 * anyone who can see the brand's posts can open it; nothing here publishes, schedules, approves or saves.
 */
export default async function PreviewPostRoute({ params }: { params: Promise<{ postId: string }> }) {
  const access = await featureAccess({
    feature: "posteditor",
    path: "/calendar",
    icon: CalendarDays,
    noBusiness: "Posts belong to a business. Create or pick one from the sidebar, then open the post again.",
    noRead: "Your role cannot see this business's posts. Ask a workspace admin for access.",
  });
  if (access.gate) return access.gate;
  const shell = await getShell();
  const { postId } = await params;
  return (
    <Suspense fallback={<CalendarLoading />}>
      <PostPreviewPage key={`${access.brandId}:${postId}`} workspaceId={access.workspaceId} brandId={access.brandId} postId={postId} perms={shell.brandPermissions} />
    </Suspense>
  );
}
