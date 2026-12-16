import { CalendarDays } from "lucide-react";
import { featureAccess } from "@/components/shell/feature-access";
import { PostEditorPage } from "@/components/workspace/post-editor/post-editor-page";
import { navFor } from "@/lib/nav";
import { getShell } from "@/lib/server-fetch";

export const metadata = { title: `Edit post · ${navFor("/calendar").title}` };

/**
 * The full-page post editor (flag `posteditor`): the channel's fields beside a preview of the post as it goes out.
 * Saving makes a new version, which needs a fresh approval (words an agent wrote, the Quality check first); nothing is approved here.
 * Who may edit is decided by the role (content.create), checked on the page and again by the server's edit action.
 */
export default async function EditPostRoute({ params, searchParams }: { params: Promise<{ postId: string }>; searchParams: Promise<{ from?: string | string[] }> }) {
  const access = await featureAccess({
    feature: "posteditor",
    path: "/calendar",
    icon: CalendarDays,
    noBusiness: "Posts belong to a business. Create or pick one from the sidebar, then open the post again.",
    noRead: "Your role cannot see this business's posts. Ask a workspace admin for access.",
  });
  if (access.gate) return access.gate;
  const shell = await getShell(); // cached: featureAccess read it already
  const { postId } = await params;
  // Where it was opened from, as sent: the page whitelists it (editorBack).
  const { from } = await searchParams;
  return <PostEditorPage key={`${access.brandId}:${postId}`} workspaceId={access.workspaceId} brandId={access.brandId} postId={postId} perms={shell.brandPermissions} from={from} />;
}
