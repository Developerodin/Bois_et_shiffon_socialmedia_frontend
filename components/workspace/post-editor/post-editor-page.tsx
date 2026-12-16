"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { ApiError, request } from "@/components/settings/api";
import { ListSkeleton } from "@/components/settings/shared";
import { LoadFailed } from "@/components/ui/load-failed";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { DraftEditor } from "@/components/workspace/draft-editor";
import { ChannelPostPreview } from "@/components/workspace/post-review/draft-section";
import type { ContentItem } from "@/components/workspace/content-panels";
import { editorBack, editorHome, editorRefusal, REFUSAL_TEXT } from "@/components/workspace/post-editor/editor-access";
import { OpenUnsavedPreview } from "@/components/workspace/post-preview/open-unsaved";
import { CHANNEL_LABEL } from "@/lib/post-labels";
import { brandBase } from "@/lib/tasks-api";

/**
 * The full-page editor for one post: read by id (so a post outside the calendar's window opens too), refused when the
 * role or the post doesn't allow editing, then the channel's fields beside the preview. Saving or cancelling returns to
 * the post in the drawer it was opened from (`from`: the Overview's, else the calendar's). The draft is read once: the version the edit is based on stays fixed, and a newer
 * one saved meanwhile meets the server's 409 with the typed text kept.
 */
export function PostEditorPage({ workspaceId, brandId, postId, perms, from }: { workspaceId: string; brandId: string; postId: string; perms: string[]; from?: unknown }) {
  const base = brandBase(workspaceId, brandId);
  const router = useRouter();
  const times = useBrandTimes(base);
  const [item, setItem] = useState<ContentItem | null>(null);
  const [state, setState] = useState<"loading" | "found" | "missing" | "failed">("loading");
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setState("loading");
    request<{ items: ContentItem[] }>(`${base}/content?id=${encodeURIComponent(postId)}`).then(
      (r) => {
        if (!live) return;
        const found = r.items.find((i) => i.id === postId) ?? null;
        setItem(found);
        setState(found ? "found" : "missing");
      },
      (e) => live && setState(e instanceof ApiError && e.status === 404 ? "missing" : "failed"),
    );
    return () => {
      live = false;
    };
  }, [base, postId, tries]);

  const back = editorBack(postId, from);
  const refusal = item ? editorRefusal(item, perms) : null;

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Link href={state === "missing" ? editorHome(from) : back} className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronLeft aria-hidden className="size-4" />
          {state === "missing" ? (editorHome(from) === "/" ? "Overview" : "Content calendar") : "Back to the post"}
        </Link>
        <h1 className="text-xl font-semibold break-words">{item ? `Edit: ${item.title}` : "Edit post"}</h1>
        {item && (
          <p className="text-sm text-muted-foreground">
            {CHANNEL_LABEL[item.channel] ?? item.channel}
            {" · "}
            {/* The brand's zone first, the viewer's own beside it when it differs. */}
            {item.scheduledFor ? `Planned for ${times.fmt(item.scheduledFor, "full")}` : "No date yet"}
            {item.latest && ` · editing v${item.latest.version}`}
          </p>
        )}
      </div>

      {state === "loading" ? (
        <div className="min-h-48"><ListSkeleton label="Loading post" rows={4} /></div>
      ) : state === "failed" ? (
        <LoadFailed what="this post" onRetry={() => setTries((n) => n + 1)} />
      ) : state === "missing" || !item ? (
        // The address names no business: a post of another one reads as missing here (review L8).
        <p role="status" className="text-sm">
          This post isn&rsquo;t in this business. It may belong to another one: switch business from the sidebar, then open the link again.
        </p>
      ) : refusal ? (
        <p role="status" className="text-sm">{REFUSAL_TEXT[refusal]}</p>
      ) : !item.latest ? (
        <p role="status" className="text-sm">This post has no draft yet. Its agents write the first one.</p>
      ) : (
        <DraftEditor
          page
          library={{ workspaceId, brandId }}
          url={`${base}/content/${encodeURIComponent(item.id)}`}
          item={item}
          onSaved={() => router.push(back)}
          onCancel={() => router.push(back)}
          preview={(posted, draft) => (
            <div className="flex flex-col gap-3">
              {/* The post on its own white surface, on the canvas. */}
              <div className="rounded-lg bg-card shadow-sm"><ChannelPostPreview channel={draft.channel ?? item.channel} posted={posted} /></div>
              <OpenUnsavedPreview workspaceId={workspaceId} brandId={brandId} postId={item.id} channel={draft.channel ?? item.channel} draft={draft} />
            </div>
          )}
        />
      )}
    </div>
  );
}
