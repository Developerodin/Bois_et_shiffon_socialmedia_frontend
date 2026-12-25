"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, request } from "@/components/settings/api";
import { EDITOR_PAGE, EDITOR_WORDS, EditorLoading } from "@/components/calendar/calendar-skeletons";
import { LoadFailed } from "@/components/ui/load-failed";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { Reveal } from "@/components/ui/skeleton";
import { DraftEditor, type EditorView, type UnsavedDraft } from "@/components/workspace/draft-editor";
import type { ContentItem } from "@/components/workspace/content-panels";
import { editorBack, editorHome, editorRefusal, ownApprovalText, REFUSAL_TEXT } from "@/components/workspace/post-editor/editor-access";
import { EditorFacts, EditorHeader } from "@/components/workspace/post-editor/editor-header";
import { LivePreview } from "@/components/workspace/post-editor/live-preview";
import { RenamePost } from "@/components/workspace/post-editor/rename-post";
import { TellTeam, usePostMessages } from "@/components/workspace/post-messages";
import { WhyEdit } from "@/components/workspace/post-editor/why-edit";
import { OpenUnsavedPreview } from "@/components/workspace/post-preview/open-unsaved";
import { storyEditText } from "@/lib/post-card";
import { brandBase } from "@/lib/tasks-api";

/** The shell's MainArea, which scrolls the page. */
const scroller = () => document.getElementById("content");

/**
 * The full-page editor for one post: read by id (so a post outside the calendar's window opens too), refused when the
 * role or the post doesn't allow editing, then the channel's fields beside the preview. Saving or cancelling returns to
 * the post in the drawer it was opened from (`from`: the Overview's, else the calendar's). The draft is read once: the version the edit is based on stays fixed, and a newer
 * one saved meanwhile meets the server's 409 with the typed text kept.
 */
export function PostEditorPage({ workspaceId, brandId, postId, perms, from }: { workspaceId: string; brandId: string; postId: string; perms: string[]; from?: unknown }) {
  const base = brandBase(workspaceId, brandId);
  const router = useRouter();
  // The draft as typed (LivePreview keeps it), for the header's preview button.
  const draft = useRef<UnsavedDraft | null>(null);
  // Where the page is too narrow for both, the fields or the preview; each keeps how far it was scrolled.
  const [view, setView] = useState<EditorView>("edit");
  const scrolled = useRef<Record<EditorView, number>>({ edit: 0, preview: 0 });
  const show = (next: EditorView) => {
    scrolled.current[view] = scroller()?.scrollTop ?? 0;
    setView(next);
  };
  useLayoutEffect(() => {
    const el = scroller();
    if (el) el.scrollTop = scrolled.current[view];
  }, [view]);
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

  // Someone who can't edit here can still say what is wrong.
  const messages = usePostMessages(base, postId, "", !!item && editorRefusal(item, perms) === "permission");
  const back = editorBack(postId, from);
  const refusal = item ? editorRefusal(item, perms) : null;

  const missing = state === "missing";
  const editing = state === "found" && !!item?.latest && !refusal;

  return (
    <div className={EDITOR_PAGE}>
      <EditorHeader
        back={missing ? editorHome(from) : back}
        backLabel={missing ? (editorHome(from) === "/" ? "Overview" : "Content calendar") : EDITOR_WORDS.back}
        title={item ? `Edit: ${item.title}` : state === "loading" ? null : EDITOR_WORDS.title}
        rename={item && perms.includes("content.create") && <RenamePost base={base} item={item} onRenamed={(title) => setItem((i) => i && { ...i, title })} />}
        facts={item && <EditorFacts base={base} item={item} perms={perms} />}
        views={editing && <SegmentedRadios size="sm" label="Show" name="ed-view" value={view} onChange={show} options={[{ value: "edit", label: "Edit" }, { value: "preview", label: "Preview" }]} />}
        action={editing && <OpenUnsavedPreview workspaceId={workspaceId} brandId={brandId} postId={item.id} channel={item.channel} draft={() => draft.current} />}
      />
      <Reveal loading={state === "loading"}>
      {state === "loading" ? (
        <EditorLoading />
      ) : state === "failed" ? (
        <LoadFailed what="this post" onRetry={() => setTries((n) => n + 1)} />
      ) : state === "missing" || !item ? (
        // The address names no business: a post of another one reads as missing here (review L8).
        <p role="status" className="text-sm">
          This post isn&rsquo;t in this business. It may belong to another one: switch business from the sidebar, then open the link again.
        </p>
      ) : refusal ? (
        <div className="flex flex-col gap-4">
          <p role="status" className="text-sm">{refusal === "story" ? storyEditText(item.channel) : REFUSAL_TEXT[refusal]}</p>
          {refusal === "permission" && <TellTeam thread={messages} />}
        </div>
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
          approvalNote={ownApprovalText(perms)}
          view={view}
          onEdit={() => view === "preview" && show("edit")}
          above={<WhyEdit latest={item.latest} />}
          preview={(posted, d) => <LivePreview workspaceId={workspaceId} brandId={brandId} item={item} draft={d} posted={posted} latest={draft} />}
        />
      )}
      </Reveal>
    </div>
  );
}
