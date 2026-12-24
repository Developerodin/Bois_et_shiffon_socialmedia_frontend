"use client";

import { useCallback, useEffect, useState, type ComponentType, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Ban, CalendarDays, CircleCheck, Copy, Hand, History, Image as ImageIcon, Info, Layers, Link as LinkIcon, MoreHorizontal, Pencil, Send, ShieldCheck, TriangleAlert, Type, UserRoundCheck } from "lucide-react";
import { request } from "@/components/settings/api";
import { FactsBar, PostPreviewLoading, PREVIEW_HEAD, PREVIEW_PAGE, PREVIEW_TITLE, PREVIEW_WORDS } from "@/components/calendar/calendar-skeletons";
import { ListSkeleton } from "@/components/settings/shared";
import { BackButton } from "@/components/ui/back-button";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LoadFailed } from "@/components/ui/load-failed";
import { PillTabs } from "@/components/ui/pill-tabs";
import { useReveal } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { useIndicator } from "@/components/ui/use-indicator";
import { PostTimeline } from "@/components/workflow/post-timeline";
import type { ContentItem } from "@/components/workspace/content-panels";
import { editorRefusal, postDrawerHref, postEditorHref } from "@/components/workspace/post-editor/editor-access";
import { mediaText, PostCanvas, previewAccount } from "@/components/workspace/post-preview/post-canvas";
import { formatOf, isVertical, PREVIEWS } from "@/components/workspace/post-preview/registry";
import { DRAFT_KEY, publishBlockers, readDraft, versionLabel, type Device, type PreviewResponse, type PreviewView, type SavedVersion } from "@/components/workspace/post-preview/types";
import { mediaFailure, usePostPreview } from "@/components/workspace/post-preview/use-post-preview";
import { BriefSection, type Brief } from "@/components/workspace/post-review/brief-section";
import { makeMainCall, VersionList, type MadeMain } from "@/components/workspace/make-main";
import { ChannelPostPreview } from "@/components/workspace/post-review/draft-section";
import { QualityCheck } from "@/components/workspace/quality-check";
import { badgeStatus, CHANNEL_LABEL, channelIcon, statusLabel } from "@/lib/post-labels";
import { brandBase } from "@/lib/tasks-api";
import { cn } from "@/lib/utils";
import { postedByHand } from "@/lib/social-channels";
import { counterMaxFor, postedLength, premiumNote, type SpecChannel } from "@/shared";

const DEVICES: { id: Device; label: string }[] = [{ id: "mobile", label: "Mobile" }, { id: "desktop", label: "Desktop" }, { id: "expanded", label: "Expanded" }];
const deviceOf = (raw: string | null): Device => DEVICES.find((d) => d.id === raw)?.id ?? "mobile";
const ATTEMPT_WORD: Record<string, string> = { SCHEDULED: "Scheduled", PUBLISHING: "Going out", PUBLISHED: "Published", PENDING_VERIFY: "Check the account", PARTIAL: "Partly posted" };
const QUALITY: Record<string, string> = { PASS: "Passed", WARN: "Passed with warnings", BLOCKER: "Has blockers" };

export { mediaFailure };

/**
 * The Post Preview: what the post will look like on its platform, for one version (or the editor's unsaved draft),
 * from the server's own published fields (shared publishContent/platformFields). Local only: nothing here publishes,
 * schedules, approves or saves. The page says what the simulation can't (readiness, quality, approval, the date)
 * beside it, never inside it: a summary with what blocks publishing on one side, the details in tabs on the other.
 * The post itself is PostCanvas, the same one the calendar's Preview draws.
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
  const reveal = useReveal(load.state === "loading");
  const unsaved = !!data?.unsaved;
  const view: PreviewView | null = data?.unsaved ?? data?.version ?? null;
  const saved: SavedVersion | null = data?.version ?? null;
  const item = data?.item;
  const Channel = channelIcon(item?.channel ?? "");
  const entry = item ? PREVIEWS[item.channel as SpecChannel] : undefined;
  const vertical = isVertical(entry, view);
  const expanded = device === "expanded" && !vertical;
  const account = data ? previewAccount(data, accountParam) : null;
  const name = account?.displayName ?? data?.brandName ?? "";
  const label = versionLabel(saved, unsaved, data?.versions ?? []);
  const canEdit = !!item && !unsaved && editorRefusal(item, perms) === null;

  async function copy(text: string, done: string, refused: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(done);
    } catch {
      setCopied(refused);
    }
  }

  return (
    <div className={PREVIEW_PAGE}>
      {/* One compact band over the page's padding (MainArea: 16 px, 24 px from sm), closed by a line: back, title and actions, facts. */}
      <header className={PREVIEW_HEAD}>
        {load.state === "missing" ? <BackButton href="/calendar" label="Content calendar" /> : <BackButton href={back} label={PREVIEW_WORDS.back} />}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
            <h1 id="pv-title" tabIndex={-1} className={PREVIEW_TITLE}>{item ? `Preview: ${item.title}` : PREVIEW_WORDS.title}</h1>
            {load.state === "loading" && <FactsBar />}
            {item && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                <Channel aria-hidden className="size-4 shrink-0" />
                <span>{[entry ? `${entry.platform} · ${formatOf(entry, view)}` : CHANNEL_LABEL[item.channel] ?? item.channel, name, view ? (unsaved ? "unsaved edit" : `draft v${saved?.version}`) : ""].filter(Boolean).join(" · ")}</span>
                <StatusBadge tone={label.tone} className="px-2">{label.text}</StatusBadge>
                <StatusBadge status={badgeStatus(stands(data!))} quiet className="px-2">{statusLabel(stands(data!))}</StatusBadge>
              </div>
            )}
          </div>
          {item && (
            <div className="flex flex-wrap items-center gap-2">
              <span role="status" className="text-xs text-muted-foreground empty:sr-only">{copied}</span>
              {canEdit && (
                <Button asChild variant="outline" size="sm">
                  <Link href={postEditorHref(postId)}><Pencil aria-hidden /> Open editor</Link>
                </Button>
              )}
              {/* What posts as text: none for a story, which posts its frames only. */}
              {view && !postsFrames(view.fields) && (
                <Button type="button" variant="outline" size="sm" onClick={() => void copy(view.text, "Text copied", "Couldn't copy: select the text and copy it instead")} disabled={!view.text}><Copy aria-hidden /> Copy text</Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" size="sm" className="w-8 px-0 pointer-coarse:w-11" aria-label="More actions"><MoreHorizontal aria-hidden /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {item.scheduledFor && <DropdownMenuItem onSelect={() => router.push(`${back}&at=${encodeURIComponent(item.scheduledFor!)}`)}><CalendarDays aria-hidden /> Show on calendar</DropdownMenuItem>}
                  {/* An unsaved edit lives in this browser tab only: its link would open nothing elsewhere. */}
                  {!unsaved && <DropdownMenuItem onSelect={() => void copy(window.location.href, "Link copied", "Couldn't copy: copy the address from the browser instead")}><LinkIcon aria-hidden /> Copy link</DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>
      </header>

      {load.state === "loading" ? (
        <PostPreviewLoading />
      ) : load.state === "failed" ? (
        <LoadFailed what="the preview" message={load.message} onRetry={retry} />
      ) : load.state === "missing" ? (
        <p role="status" className="text-sm">This post or version isn&rsquo;t in this business. It may belong to another one: switch business from the sidebar, then open the link again.</p>
      ) : load.state === "draftGone" ? (
        <p role="status" className="text-sm">This unsaved preview is no longer available. Open it again from the editor.</p>
      ) : !data || !item ? null : (
        <div className={cn("flex min-w-0 flex-col gap-3", reveal)}>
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
              <span>v{saved.version} is not what publishes: v{data.versions[0]?.version} is the latest draft.</span>
            </p>
          )}
          {unsaved && (
            <p role="status" className="flex items-start gap-2.5 rounded-inset border border-status-info/30 bg-status-info/10 px-4 py-3 text-sm">
              <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-status-info" />
              <span><span className="font-medium">Unsaved:</span> your edit as typed in the editor. It isn&rsquo;t saved or approved.</span>
            </p>
          )}
          {/*
            By the room on the page (@container/pv; the docked chat takes from it): summary, post and details side by
            side from 1000 px; from 700 px the post with both stacked beside it; below that one column, the summary and what
            blocks publishing sharing a row while it lasts. Expanded is a
            wide layout, so it keeps one column beside it at most, and under 1000 px both go under the post.
          */}
          <div className={cn("grid items-start gap-4", expanded ? "@min-[700px]/pv:grid-cols-2 @min-[1000px]/pv:grid-cols-[minmax(0,1fr)_21rem] @min-[1000px]/pv:grid-rows-[auto_1fr]" : "@min-[700px]/pv:grid-cols-[minmax(0,1fr)_21rem] @min-[700px]/pv:grid-rows-[auto_1fr] @min-[1000px]/pv:grid-cols-[minmax(13rem,0.8fr)_minmax(26rem,1.3fr)_minmax(21rem,1fr)] @min-[1000px]/pv:grid-rows-none")}>
            <div className={cn("flex min-w-0 flex-col gap-4 [&>*]:flex-1 @min-[540px]/pv:flex-row @min-[700px]/pv:flex-col @min-[700px]/pv:[&>*]:flex-none", expanded ? "@min-[700px]/pv:row-start-2 @min-[1000px]/pv:col-start-2 @min-[1000px]/pv:row-start-1" : "@min-[700px]/pv:col-start-2 @min-[700px]/pv:row-start-1 @min-[1000px]/pv:col-start-1")}>
              <PostSummary data={data} view={view} unsaved={unsaved} name={name} reviewHref={back} />
            </div>
            <div className={cn("min-w-0", expanded ? "@min-[700px]/pv:col-span-2 @min-[700px]/pv:row-start-1 @min-[1000px]/pv:col-span-1 @min-[1000px]/pv:row-span-2" : "@min-[700px]/pv:col-start-1 @min-[700px]/pv:row-span-2 @min-[700px]/pv:row-start-1 @min-[1000px]/pv:col-start-2 @min-[1000px]/pv:row-span-1")}>
              <PostCanvas phone={device === "mobile" || vertical} className="border-0 bg-accent sm:px-4 sm:py-4" data={data} view={view} name={name} device={device} failed={failed} onFailed={onFailed} nonce={nonce} />
            </div>
            <div className={cn("min-w-0", expanded ? "@min-[700px]/pv:col-start-2 @min-[700px]/pv:row-start-2" : "@min-[700px]/pv:col-start-2 @min-[700px]/pv:row-start-2 @min-[1000px]/pv:col-start-3 @min-[1000px]/pv:row-start-1")}>
              <DetailsPanel base={base} data={data} view={view} saved={saved} unsaved={unsaved} byHand={postedByHand(item.channel, data.byHand)} onMadeMain={() => (v ? set("v", null) : retry())} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void }) {
  const { ref, style: pill } = useIndicator<HTMLDivElement>(value, "box");
  return (
    <div ref={ref} role="radiogroup" aria-label={label} className="relative inline-flex rounded-xl border border-border bg-card p-0.5">
      <span aria-hidden="true" className="slide-indicator pointer-events-none absolute left-0 top-0 rounded-lg bg-accent ring-1 ring-control [--slide-width:250ms]" style={pill} />
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          disabled={o.disabled}
          onClick={() => onChange(o.id)}
          className={cn("relative min-h-8 rounded-lg px-3 text-sm pointer-coarse:min-h-11 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", o.id === value ? "font-medium text-accent-foreground" : "text-muted-foreground hover:text-foreground", o.id === value && pill.opacity !== 1 && "bg-accent ring-1 ring-control")}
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
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {data.accounts.length > 1 && (
        <label className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          Account
          <select className={select} value={account ?? ""} onChange={(e) => onAccount(e.target.value)}>
            {account === null && <option value="" disabled>{data.item.channel === "LINKEDIN_POST" ? "No Page chosen" : "No account chosen"}</option>}
            {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.displayName}</option>)}
          </select>
        </label>
      )}
      {!unsaved && data.versions.length > 1 && (
        <label className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          Version
          <select className={select} value={String(data.version?.version ?? latest)} onChange={(e) => onVersion(Number(e.target.value) === latest ? null : e.target.value)}>
            {data.versions.map((x) => <option key={x.version} value={x.version}>v{x.version} · {versionLabel({ ...x, latest: x.version === latest }, false, data.versions).text}</option>)}
          </select>
        </label>
      )}
      {/* A phone already is the mobile view: no Desktop or Expanded there. */}
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground max-sm:hidden">
        <span>View</span>
        <Segmented label="View" value={vertical ? "mobile" : device} onChange={onDevice} options={DEVICES.map((d) => ({ ...d, disabled: vertical && d.id !== "mobile" }))} />
        {vertical && <span className="text-xs">Full screen on a phone only: it has no desktop layout.</span>}
      </div>
    </div>
  );
}

/** Channels whose details show the posted text's count: X (the brief asks for it there). */
const COUNTED: readonly string[] = ["X_POST"];

/**
 * The posted text's length against the channel's limit (counterMaxFor), as the drawer counts it, on the channels in
 * COUNTED; null elsewhere (readiness already says when text is over a limit). `note`: over X's 280, which isn't an error.
 */
export function textCount(channel: string, text: string, premium?: boolean | null): { n: number; max: number; over: boolean; note: string | null } | null {
  if (!COUNTED.includes(channel)) return null;
  const n = postedLength(channel, text);
  const max = counterMaxFor(channel, n, premium);
  const note = premiumNote(channel, n, premium);
  return { n, max, over: n > max && !note, note };
}

type Icon = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

function Row({ icon: Icon, term, children }: { icon: Icon; term: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[1rem_5.5rem_minmax(0,1fr)] gap-x-2.5 border-t border-border/60 py-2.5 text-sm first:border-t-0">
      <Icon aria-hidden className="mt-0.5 size-4 text-muted-foreground" />
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** Where the post stands, for its badge (statusLabel, badgeStatus). */
const stands = (d: PreviewResponse) => ({ status: d.item.status, wontGoOut: d.wontGoOut });

const CARD = "rounded-card border border-card-line bg-card p-4";
/** An instant in the version's own zone (the brand's, sent with it), else UTC. */
const inZone = (at: string, zone: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: zone }).format(new Date(at));
const plannedFor = (data: PreviewResponse, zone: string) => (data.item.scheduledFor ? `${inZone(data.item.scheduledFor, zone)} (${zone})` : "No date yet");

/** The post at a glance, and what blocks publishing it with the way to fix that: in the review panel. */
function PostSummary({ data, view, unsaved, name, reviewHref }: { data: PreviewResponse; view: PreviewView | null; unsaved: boolean; name: string; reviewHref: string }) {
  const { item } = data;
  const entry = PREVIEWS[item.channel as SpecChannel];
  const Channel = channelIcon(item.channel);
  const blockers = publishBlockers(data, view);
  return (
    <>
      <section aria-labelledby="pv-summary" className={CARD}>
        <h2 id="pv-summary" className="text-sm font-semibold">Post summary</h2>
        <ul className="mt-3 flex flex-col gap-3 text-sm">
          <li className="flex gap-2.5">
            <Channel aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 break-words">{entry?.platform ?? CHANNEL_LABEL[item.channel] ?? item.channel}{name && <span className="block text-xs text-muted-foreground">{name}</span>}</span>
          </li>
          <li className="flex gap-2.5">
            <ImageIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>{entry ? `${formatOf(entry, view)} (${mediaText(view)})` : mediaText(view)}</span>
          </li>
          <li className="flex gap-2.5">
            <CalendarDays aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span><span className="block text-xs text-muted-foreground">Planned for</span>{plannedFor(data, view?.timeZone ?? "UTC")}</span>
          </li>
          <li className="flex gap-2.5">
            <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span className="flex flex-col items-start gap-1"><span className="text-xs text-muted-foreground">Status</span><StatusBadge status={badgeStatus(stands(data))} className="px-2">{statusLabel(stands(data))}</StatusBadge></span>
          </li>
        </ul>
        {data.wontGoOut && <p role="status" className="mt-3 text-sm text-warning-ink">{data.wontGoOut}</p>}
      </section>
      {blockers.length > 0 && (
        <section role="status" aria-label="Publishing blocked" className="rounded-card border border-warning/30 bg-warning/10 p-4 text-sm">
          <p className="flex items-start gap-2 font-medium text-warning-ink">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
            Publishing blocked{unsaved ? " (if saved as it is)" : ""}
          </p>
          <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-10">
            {blockers.map((b) => <li key={b.code + b.message}>{b.message}</li>)}
          </ul>
          {!unsaved && blockers.some((b) => b.code !== "off") && <Link href={reviewHref} className="ml-6 mt-2 inline-flex items-center rounded-sm font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11">Open the review to fix this</Link>}
        </section>
      )}
    </>
  );
}

type Tab = "details" | "content" | "brief" | "checks" | "history";
const TABS: { key: Tab; label: string }[] = [{ key: "details", label: "Details" }, { key: "content", label: "Content" }, { key: "brief", label: "Brief" }, { key: "checks", label: "Checks" }, { key: "history", label: "History" }];
/** The review panel's sections carry a line above them that a tab's panel doesn't need. */
const BARE = "[&>section]:border-t-0 [&>section]:pt-0";

/**
 * Everything the simulation doesn't show, in tabs: the version's facts; its text as it posts; and, with the review
 * panel's own parts, the brief, the quality check and the timeline (read when their tab is first opened).
 */
export function DetailsPanel({ base, data, view, saved, unsaved, byHand, onMadeMain }: { /** An older version was made the main one: read the preview again. */ onMadeMain: () => void; base: string; data: PreviewResponse; view: PreviewView | null; saved: SavedVersion | null; unsaved: boolean; byHand: boolean }) {
  const [tab, setTab] = useState<Tab>("details");
  const { id } = data.item;
  // The brief and the check aren't in the preview's answer: the post itself is read for them, once.
  const needsPost = tab === "brief" || tab === "checks";
  const [post, setPost] = useState<ContentItem | null | "failed">(null);
  const [tries, setTries] = useState(0);
  const wanted = needsPost && post === null;
  // Another version is the latest now (an older one made the main one): what was read is about the old one.
  const latest = data.versions[0]?.version;
  const [readFor, setReadFor] = useState(latest);
  if (readFor !== latest) {
    setReadFor(latest);
    setPost(null);
  }
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    request<{ items: ContentItem[] }>(`${base}/content?id=${encodeURIComponent(id)}`).then(
      (r) => live && setPost(r.items[0] ?? "failed"),
      () => live && setPost("failed"),
    );
    return () => {
      live = false;
    };
  }, [wanted, base, id, latest, tries]);
  const loadedPost = post === "failed" ? (
    <LoadFailed what={tab === "brief" ? "the brief" : "the checks"} onRetry={() => { setPost(null); setTries((n) => n + 1); }} />
  ) : post === null ? (
    <ListSkeleton label="Loading" rows={3} />
  ) : tab === "brief" ? (
    <div className={BARE}><BriefSection brief={{ ...(post.brief as Brief | null), ...(post.products?.length ? { products: post.products.map((p) => p.name) } : {}) }} /></div>
  ) : post.latest?.check ? (
    <div className="flex flex-col gap-3">
      {(unsaved || (saved && saved.version !== post.latest.version)) && <p className="text-xs text-muted-foreground">These are for v{post.latest.version}, the latest saved draft, not the version shown here.</p>}
      <QualityCheck check={post.latest.check} optional={post.latest.checkOptional} />
    </div>
  ) : (
    <p className="text-sm text-muted-foreground">{post.latest?.checkOptional ? "Not checked. Quality check is optional for posts you write." : "Not checked yet. The quality check runs after the draft is written."}</p>
  );
  return (
    <aside aria-label="About this preview" className={cn(CARD, "flex min-w-0 flex-col gap-3")}>
      <PillTabs size="sm" tabs={TABS} current={tab} onPick={setTab} idPrefix="pv" label="Post details" />
      <div role="tabpanel" id={`pv-panel-${tab}`} aria-labelledby={`pv-tab-${tab}`} className="min-w-0">
        {tab === "details" ? <Facts data={data} view={view} saved={saved} unsaved={unsaved} byHand={byHand} /> : tab === "content" ? <Content channel={data.item.channel} view={view} byHand={byHand} /> : tab === "history" ? <PostHistory base={base} data={data} onMadeMain={unsaved ? undefined : onMadeMain} /> : loadedPost}
      </div>
    </aside>
  );
}

/** A story, on Instagram or Facebook: its frames go out, no text. */
const postsFrames = (f: PreviewView["fields"]) => "format" in f && f.format === "story";

/** The version's text as it posts, with its alt text. A story posts its frames only. */
function Content({ channel, view, byHand }: { channel: string; view: PreviewView | null; byHand: boolean }) {
  if (!view) return <p className="text-sm text-muted-foreground">No draft yet.</p>;
  const f = view.fields;
  if (postsFrames(f)) return <p className="text-sm text-muted-foreground">A story posts its frames only: it has no text.</p>;
  const pin = f.platform === "pinterest" ? f : null;
  const alt = "altText" in f ? f.altText : null;
  return (
    <div className="flex flex-col gap-3 text-sm">
      {f.platform === "youtube" && <p><span className="block text-xs text-muted-foreground">Title</span>{f.title}</p>}
      <div className="break-words"><ChannelPostPreview channel={channel} posted={pin ? { text: pin.description, title: pin.title, link: pin.link } : { text: view.text }} byHand={byHand} premium={view.premium} /></div>
      {alt && <p className="break-words"><span className="block text-xs text-muted-foreground">Alt text</span>{alt}</p>}
    </div>
  );
}

/** Its versions, newest first (the first is the main one), then the post's steps. `onMadeMain`: absent on an unsaved edit. */
export function PostHistory({ base, data, onMadeMain }: { base: string; data: PreviewResponse; onMadeMain?: () => void }) {
  const latest = data.versions[0]?.version ?? 0;
  const make = async (shown: number, from: number) => {
    const { madeMain } = await request<{ madeMain?: MadeMain }>(`${base}/content/${encodeURIComponent(data.item.id)}`, { method: "POST", body: JSON.stringify(makeMainCall(shown, from)) });
    onMadeMain?.();
    return madeMain;
  };
  return (
    <div className="flex flex-col gap-4">
      {data.versions.length > 0 && (
        <section aria-labelledby="pv-versions">
          <h2 id="pv-versions" className="text-sm font-semibold">Versions</h2>
          <div className="mt-2"><VersionList versions={data.versions} focusId="pv-title" onMake={onMadeMain && data.canMakeMain ? make : undefined} /></div>
        </section>
      )}
      <div className={BARE}><PostTimeline base={base} itemId={data.item.id} refreshKey={`${data.item.status}:${latest}`} /></div>
    </div>
  );
}

/** Version, media, readiness (the server's own words), quality, approval and the planned date in the brand's zone. */
function Facts({ data, view, saved, unsaved, byHand }: { data: PreviewResponse; view: PreviewView | null; saved: SavedVersion | null; unsaved: boolean; byHand: boolean }) {
  const label = versionLabel(saved, unsaved, data.versions);
  const r = view?.readiness ?? null;
  const { status } = data.item;
  const blocked = publishBlockers(data, view).length;
  const publishing = blocked ? `Blocked: ${blocked} reason${blocked === 1 ? "" : "s"}`
    : status === "SCHEDULED" || status === "PUBLISHED" ? statusLabel(stands(data))
    : r?.ready ? "Ready to publish"
    : r?.blockers.some((b) => b.code === "manual") ? "By hand" : status === "AWAITING_APPROVAL" ? "Waiting for approval" : "Not approved";
  const count = view ? textCount(data.item.channel, view.text, view.premium) : null;
  const zone = view?.timeZone ?? "UTC";
  return (
    <>
      <dl className="-mt-1 flex flex-col">
        <Row icon={Layers} term="Version">
          {unsaved ? "Unsaved edit (not a version yet)" : saved ? `v${saved.version}, ${label.text.toLowerCase()}` : "None"}
          {saved && !saved.latest && <span className="block text-xs text-muted-foreground">Not what publishes: v{data.versions[0]?.version} is the latest draft.</span>}
        </Row>
        <Row icon={ImageIcon} term="Media"><span className="inline-block first-letter:uppercase">{mediaText(view)}</span></Row>
        {count && <Row icon={Type} term="Text"><span className={cn("tabular-nums", count.over && "font-medium text-destructive")}>{count.n} / {count.max} characters</span>{count.note && <span className="block text-xs text-warning-ink">{count.note}</span>}</Row>}
        {byHand && <Row icon={Hand} term="Posting">By hand: nothing goes out on its own. Copy the text and download the picture when you post it.</Row>}
        <Row icon={blocked ? Ban : Send} term="Publishing">
          {!r ? <span className="text-muted-foreground">Judged on the latest draft only.</span> : publishing}
        </Row>
        {!unsaved && <Row icon={ShieldCheck} term="Quality">{saved?.quality ? saved.checkOptional && saved.quality !== "PASS" ? "Suggestions" : QUALITY[saved.quality] ?? saved.quality : saved?.checkOptional ? "Optional, not checked" : "Not checked yet"}</Row>}
        <Row icon={UserRoundCheck} term="Approval">{label.text}</Row>
        <Row icon={CalendarDays} term="Planned for">{plannedFor(data, zone)}</Row>
        {data.attempts?.map((a) => (
          <Row key={a.status + a.at} icon={History} term={ATTEMPT_WORD[a.status] ?? a.status}>
            {inZone(a.at, zone)} ({zone}), carries {a.version ? `v${a.version}` : "an earlier draft"}
            {a.version && saved && a.version !== saved.version && <span className="block text-xs text-muted-foreground">Not the version shown here.</span>}
          </Row>
        ))}
      </dl>
      <p className="mt-1 text-xs text-muted-foreground">An accurate composition approximation, not a pixel-identical screenshot. Likes, comments and other numbers are left out.</p>
    </>
  );
}
