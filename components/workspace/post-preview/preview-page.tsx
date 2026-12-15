"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, Copy, History, Info, Pencil, TriangleAlert } from "lucide-react";
import { ListSkeleton } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { LoadFailed } from "@/components/ui/load-failed";
import { StatusBadge } from "@/components/ui/status-badge";
import { editorRefusal, postDrawerHref, postEditorHref } from "@/components/workspace/post-editor/editor-access";
import { mediaText, PostCanvas, previewAccount } from "@/components/workspace/post-preview/post-canvas";
import { formatOf, isVertical, PREVIEWS } from "@/components/workspace/post-preview/registry";
import { DRAFT_KEY, readDraft, versionLabel, type Device, type PreviewResponse, type PreviewView, type SavedVersion } from "@/components/workspace/post-preview/types";
import { mediaFailure, usePostPreview } from "@/components/workspace/post-preview/use-post-preview";
import { CHANNEL_LABEL, STATUS_LABEL } from "@/lib/post-labels";
import { brandBase } from "@/lib/tasks-api";
import { cn } from "@/lib/utils";
import { CHANNEL_SPEC, type SpecChannel } from "@/shared";

const DEVICES: { id: Device; label: string }[] = [{ id: "mobile", label: "Mobile" }, { id: "desktop", label: "Desktop" }, { id: "expanded", label: "Expanded" }];
const deviceOf = (raw: string | null): Device => DEVICES.find((d) => d.id === raw)?.id ?? "mobile";
const ATTEMPT_WORD: Record<string, string> = { SCHEDULED: "Scheduled", PUBLISHING: "Going out", PUBLISHED: "Published", PENDING_VERIFY: "Check the account", PARTIAL: "Partly posted" };
const QUALITY: Record<string, string> = { PASS: "Passed", WARN: "Passed with warnings", BLOCKER: "Has blockers" };

export { mediaFailure };

/**
 * The Post Preview: what the post will look like on its platform, for one version (or the editor's unsaved draft),
 * from the server's own published fields (shared publishContent/platformFields). Local only: nothing here publishes,
 * schedules, approves or saves. The page says what the simulation can't (readiness, quality, approval, the date)
 * beside it, never inside it.
 */
export function PostPreviewPage({ workspaceId, brandId, postId, perms }: { workspaceId: string; brandId: string; postId: string; perms: string[] }) {
  const base = brandBase(workspaceId, brandId);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const v = params.get("v");
  const draftId = params.get("draft");
  // The view is local state, so a press always shows at once; the address follows with history.replaceState (no
  // server round trip: a router navigation re-renders the server page, and a failed one left the view unchanged).
  const [device, setDeviceState] = useState<Device>(() => deviceOf(params.get("device")));
  const setDevice = useCallback((d: Device) => {
    setDeviceState(d);
    const q = new URLSearchParams(window.location.search);
    if (d === "mobile") q.delete("device");
    else q.set("device", d);
    const s = q.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${s ? `?${s}` : ""}`);
  }, []);
  const accountParam = params.get("account");
  const [copied, setCopied] = useState<string | null>(null);

  const set = useCallback((key: string, value: string | null) => {
    const q = new URLSearchParams(params.toString());
    if (value === null) q.delete(key);
    else q.set(key, value);
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  }, [params, pathname, router]);

  const readUnsaved = useCallback(() => readDraft(sessionStorage.getItem(DRAFT_KEY(draftId!)), { workspaceId, brandId, postId }), [draftId, workspaceId, brandId, postId]);
  const { load, failed, onFailed, nonce, retry } = usePostPreview({ base, postId, version: v, unsaved: draftId ? readUnsaved : undefined });

  const back = postDrawerHref(postId);
  const data = load.state === "ok" ? load.data : null;
  const unsaved = !!data?.unsaved;
  const view: PreviewView | null = data?.unsaved ?? data?.version ?? null;
  const saved: SavedVersion | null = data?.version ?? null;
  const item = data?.item;
  const entry = item ? PREVIEWS[item.channel as SpecChannel] : undefined;
  const vertical = isVertical(entry, view);
  const account = data ? previewAccount(data, accountParam) : null;
  const name = account?.displayName ?? data?.brandName ?? "";
  const label = versionLabel(saved, unsaved);
  const canEdit = !!item && !unsaved && editorRefusal(item, perms) === null;

  async function copy() {
    if (!view) return;
    try {
      await navigator.clipboard.writeText(view.text);
      setCopied("Text copied");
    } catch {
      setCopied("Couldn't copy: select the text and copy it instead");
    }
  }

  return (
    <div className="post-fields mx-auto flex w-full min-w-0 max-w-7xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Link href={load.state === "missing" ? "/calendar" : back} className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronLeft aria-hidden className="size-4" />
          {load.state === "missing" ? "Content calendar" : "Back to post"}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <h1 className="text-xl font-semibold break-words">{item ? `Preview: ${item.title}` : "Post preview"}</h1>
            {item && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                <span>{[entry ? `${entry.platform} · ${formatOf(entry, view)}` : CHANNEL_LABEL[item.channel] ?? item.channel, name, view ? (unsaved ? "unsaved edit" : `draft v${saved?.version}`) : ""].filter(Boolean).join(" · ")}</span>
                <StatusBadge tone={label.tone} className="px-2">{label.text}</StatusBadge>
                <StatusBadge status={item.status} quiet className="px-2">{STATUS_LABEL[item.status] ?? item.status}</StatusBadge>
              </div>
            )}
          </div>
          {view && (
            <div className="flex flex-wrap gap-2">
              {canEdit && (
                <Button asChild variant="outline" size="sm">
                  <Link href={postEditorHref(postId)}><Pencil aria-hidden /> Open editor</Link>
                </Button>
              )}
              {/* What posts as text: none for a story, which posts its frames only. */}
              {!(view.fields.platform === "instagram" && view.fields.format === "story") && (
                <Button type="button" variant="outline" size="sm" onClick={() => void copy()} disabled={!view.text}><Copy aria-hidden /> Copy text</Button>
              )}
            </div>
          )}
        </div>
        {copied && <p role="status" className="text-xs text-muted-foreground">{copied}</p>}
      </div>

      {load.state === "loading" ? (
        <div className="min-h-48"><ListSkeleton label="Loading the preview" rows={4} /></div>
      ) : load.state === "failed" ? (
        <LoadFailed what="the preview" message={load.message} onRetry={retry} />
      ) : load.state === "missing" ? (
        <p role="status" className="text-sm">This post or version isn&rsquo;t in this business. It may belong to another one: switch business from the sidebar, then open the link again.</p>
      ) : load.state === "draftGone" ? (
        <p role="status" className="text-sm">This unsaved preview is no longer available. Open it again from the editor.</p>
      ) : !data || !item ? null : (
        <>
          <Controls
            data={data}
            device={device}
            vertical={vertical}
            account={account?.id ?? null}
            unsaved={unsaved}
            onDevice={setDevice}
            onAccount={(id) => set("account", id)}
            onVersion={(n) => set("v", n)}
          />
          {saved && !saved.latest && (
            <p role="status" className="flex items-start gap-2.5 rounded-inset border border-border bg-muted px-4 py-3 text-sm">
              <History aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span>v{saved.version} is not what publishes: v{data.versions[0]?.version} is the latest draft{saved.state === "approvedEarlier" ? ", and v" + saved.version + "'s approval no longer holds" : ""}.</span>
            </p>
          )}
          {unsaved && (
            <p role="status" className="flex items-start gap-2.5 rounded-inset border border-status-info/30 bg-status-info/10 px-4 py-3 text-sm">
              <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-status-info" />
              <span><span className="font-medium">Unsaved:</span> your edit as typed in the editor. It isn&rsquo;t saved or approved.</span>
            </p>
          )}
          {view?.readiness && !view.readiness.ready && (
            <div role="status" className="flex items-start gap-2.5 rounded-inset border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
              <div className="min-w-0">
                <p className="font-medium text-warning-ink">Publishing blocked{unsaved ? " (if saved as it is)" : ""}</p>
                <ul className="mt-1 list-disc pl-5">
                  {view.readiness.blockers.map((b) => <li key={b.code + b.message}>{b.message}</li>)}
                </ul>
              </div>
            </div>
          )}
          {/* Expanded is a wide layout: the details go under it instead of beside it. */}
          <div className={cn("grid gap-5", !(device === "expanded" && !vertical) && "lg:grid-cols-[minmax(0,1fr)_18rem]")}>
            <PostCanvas data={data} view={view} name={name} device={device} failed={failed} onFailed={onFailed} nonce={nonce} />
            <DetailsPanel data={data} view={view} saved={saved} unsaved={unsaved} byHand={CHANNEL_SPEC[item.channel as SpecChannel]?.provider === null} />
          </div>
        </>
      )}
    </div>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl border border-border bg-card p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          disabled={o.disabled}
          onClick={() => onChange(o.id)}
          className={cn("min-h-8 rounded-lg px-3 text-sm pointer-coarse:min-h-11 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", o.id === value ? "bg-accent font-medium text-accent-foreground ring-1 ring-control" : "text-muted-foreground hover:text-foreground")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Account (the post's own platform's connected accounts), version, and device. Local only. */
function Controls({ data, device, vertical, account, unsaved, onDevice, onAccount, onVersion }: { data: PreviewResponse; device: Device; vertical: boolean; account: string | null; unsaved: boolean; onDevice: (d: Device) => void; onAccount: (id: string) => void; onVersion: (v: string | null) => void }) {
  const select = "h-9 min-w-0 max-w-full rounded-control border border-control bg-card px-3 text-sm pointer-coarse:h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const latest = data.versions[0]?.version;
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
      {data.accounts.length > 1 && (
        <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
          Account
          <select className={select} value={account ?? ""} onChange={(e) => onAccount(e.target.value)}>
            {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.displayName}</option>)}
          </select>
        </label>
      )}
      {!unsaved && data.versions.length > 1 && (
        <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
          Version
          <select className={select} value={String(data.version?.version ?? latest)} onChange={(e) => onVersion(Number(e.target.value) === latest ? null : e.target.value)}>
            {data.versions.map((x) => <option key={x.version} value={x.version}>v{x.version} · {versionLabel({ state: x.state, latest: x.version === latest }, false).text}</option>)}
          </select>
        </label>
      )}
      {/* A phone already is the mobile view: no Desktop or Expanded there. */}
      <div className="flex flex-col gap-1 text-xs font-medium text-muted-foreground max-sm:hidden">
        <span>View</span>
        <Segmented label="View" value={vertical ? "mobile" : device} onChange={onDevice} options={DEVICES.map((d) => ({ ...d, disabled: vertical && d.id !== "mobile" }))} />
        {vertical && <span className="font-normal">Full screen on a phone only: it has no desktop layout.</span>}
      </div>
    </div>
  );
}

/** Channels whose details show the posted text's count: X (the brief asks for it there). */
const COUNTED: readonly string[] = ["X_POST"];

/**
 * The posted text's length against the channel's limit (CHANNEL_SPEC text.max), as the drawer counts it, on the
 * channels in COUNTED; null elsewhere (readiness already says when text is over a limit).
 */
export function textCount(channel: string, text: string): { n: number; max: number; over: boolean } | null {
  const max = CHANNEL_SPEC[channel as SpecChannel]?.text.max;
  if (!max || !COUNTED.includes(channel)) return null;
  return { n: text.length, max, over: text.length > max };
}

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

/**
 * Everything the simulation doesn't show, beside it: version, media, readiness (the server's own words), quality,
 * approval and the planned date in the brand's zone. Below lg it folds under the post.
 */
function DetailsPanel({ data, view, saved, unsaved, byHand }: { data: PreviewResponse; view: PreviewView | null; saved: SavedVersion | null; unsaved: boolean; byHand: boolean }) {
  const label = versionLabel(saved, unsaved);
  // Read once on mount: open beside the post from lg, folded below it.
  const [wide, setWide] = useState(true);
  useEffect(() => setWide(window.matchMedia("(min-width: 1024px)").matches), []);
  const r = view?.readiness ?? null;
  const count = view ? textCount(data.item.channel, view.text) : null;
  const zone = view?.timeZone ?? "UTC";
  const when = data.item.scheduledFor
    ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: zone }).format(new Date(data.item.scheduledFor))
    : null;
  const body = (
    <dl className="flex flex-col gap-3">
      <Row term="Version">{unsaved ? "Unsaved edit (not a version yet)" : saved ? `v${saved.version}, ${label.text.toLowerCase()}` : "None"}</Row>
      {saved && !saved.latest && <p className="text-xs text-muted-foreground">Not what publishes: v{data.versions[0]?.version} is the latest draft.</p>}
      <Row term="Media">{mediaText(view)}</Row>
      {count && <Row term="Text"><span className={cn("tabular-nums", count.over && "font-medium text-destructive")}>{count.n} / {count.max} characters</span></Row>}
      {byHand && <Row term="Posting">By hand: nothing goes out on its own. Copy the text and download the picture when you post it.</Row>}
      <Row term="Publishing">
        {!r ? (
          <span className="text-muted-foreground">Judged on the latest draft only.</span>
        ) : r.ready ? (
          "Ready to publish"
        ) : (
          `Blocked: ${r.blockers.length} reason${r.blockers.length === 1 ? "" : "s"}, listed above the post`
        )}
      </Row>
      {!unsaved && <Row term="Quality">{saved?.quality ? QUALITY[saved.quality] ?? saved.quality : "Not checked yet"}</Row>}
      <Row term="Approval">{label.text}</Row>
      <Row term="Planned for">{when ? `${when} (${zone})` : "No date yet"}</Row>
      {data.attempts?.map((a) => (
        <Row key={a.status + a.at} term={ATTEMPT_WORD[a.status] ?? a.status}>
          {new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: zone }).format(new Date(a.at))} ({zone}), carries {a.version ? `v${a.version}` : "an earlier draft"}
          {a.version && saved && a.version !== saved.version && <span className="block text-xs text-muted-foreground">Not the version shown here.</span>}
        </Row>
      ))}
    </dl>
  );
  const note = <p className="text-xs text-muted-foreground">An accurate composition approximation, not a pixel-identical screenshot. Likes, comments and other numbers are left out.</p>;
  return (
    <aside aria-label="About this preview" className="h-fit rounded-card border border-card-line bg-card p-5">
      {/* Open beside the post on wide screens; folded under it below lg (tablet and phone), one tap to open. */}
      <details open={wide} className="group">
        <summary className="cursor-pointer text-sm font-semibold marker:text-muted-foreground">Details</summary>
        <div className="mt-3 flex flex-col gap-4">{body}{note}</div>
      </details>
    </aside>
  );
}
