"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { CalendarClock, Check, CircleAlert, Download, ExternalLink, ImageUp, Info, LoaderCircle, Plus, Send, ShieldCheck, Undo2, Upload, X } from "lucide-react";
import { ApiError, errorMessage, request } from "@/components/settings/api";
import { CONNECTIONS_PAGE, NEEDS_CONNECTOR, PROVIDER_NAME } from "@/lib/social-channels";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { pictureCount } from "@/components/library/api";
import { UploadText } from "@/components/library/upload-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { JOB_INTERVALS, putShared, useJob } from "@/components/workspace/use-job";
import { approvalSummary, DateTimeField, rowDateProblem, wallProblem, WarningLines } from "@/components/workspace/post-date-field";
import { DATE_CHANGE_HINT, DateChangedDialog, dateChangedOf, nextPrefill, NO_PREFILL, PlannedNotBooked, plannedNotBooked, sameMinute, type DateChanged } from "@/components/workspace/publish-date";
import { LoadFailed } from "@/components/ui/load-failed";
import type { PreviewResponse } from "@/components/workspace/post-preview/types";
import { useBrandTimes, type BrandTimes } from "@/components/shell/brand-zone";
import { accountGone, accountsBroken, addedTooMany, addPhotosEdit, EDITABLE, afterSave, afterShow, approvalStop, arrivedSince, ownSaveOnPin, boardChoice, copyNote, plannedAccount, decideCall, heldFor, issueNote, keepsVideo, defaultAccount, namesAccount, plannedGone, postedTextEdit, draftPictureCount, mergeBoards, nonJpeg, photoShortfall, publishBlocker, publishCalls, usablePhotos, videoEdit, type ApprovalPin, type CopyFor } from "@/components/workspace/release";
import { reelUploadText, uploadClip } from "@/components/workspace/youtube-post-fields";
import { MadeWithAi, ShortenToPost, TickOnX, UnsavedShorter, XNotes } from "@/components/workspace/x-post";
import { ApprovalBar, APPROVAL_PRIMARY } from "@/components/workspace/approval-bar";
import { PeekSlot } from "@/components/workspace/peek";
import { SendBack, sentBackText, type SendBackAsk, type SentBack } from "@/components/workspace/send-back";
import { MakeMain, makeMainCall, VersionList, type MadeMain } from "@/components/workspace/make-main";
import { ManualPostTools } from "@/components/workspace/manual-post-tools";
import { goToSection } from "@/components/workspace/post-review/checks-section";
import { approvalMark, type AlsoOnPost, type Readiness } from "@/components/workspace/post-review/review-state";
import type { ProductCardData } from "@/components/workspace/post-review/product-cards";
import { downloadFile } from "@/lib/download";
import { mainVersionText, typeChangeText, type MainVersion, type TypeChange } from "@/lib/post-timeline";
import { instantOf, usableZone, wallIn } from "@/lib/zoned-time";
import { cn } from "@/lib/utils";
import { ListSkeleton } from "@/components/settings/shared";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { StatusBadge } from "@/components/ui/status-badge";
import { byHandSteps, safeHttpUrl, X_NEEDS_PREMIUM, X_PREMIUM_RECONNECT, zoneCity, type PostDateWarning, type XPostView } from "@/shared";

type Attempt = {
  id: string;
  status: "SCHEDULED" | "PUBLISHING" | "PUBLISHED" | "PARTIAL" | "FAILED" | "PENDING_VERIFY" | "CANCELLED";
  provider: string;
  account: string;
  /** Only for people who publish (older servers omit it). */
  connectionId?: string;
  runAt: string;
  publishedAt: string | null;
  externalUrl: string | null;
  error: string | null;
  by: string;
  /** The draft version it carries (older servers omit it). */
  version?: number | null;
  /** A story attempt: how many frames it has and which are out (0-based `i`). */
  frames?: number;
  progress?: { i: number; state: "publishing" | "published" | "not-posted" }[];
  /**
   * Why it was refused, when the reason is outside the post (server REFUSAL): "connection.reconnect" (Meta refused the
   * account for the app; it needs reconnecting), "pinterest.trialAccess" (the Pinterest app is on Trial access); a
   * story's own codes too. `error` then says it in plain words. Older servers omit it.
   */
  code?: string | null;
};
type Decision = { id: string; verdict: "APPROVED" | "CHANGES_REQUESTED" | "REJECTED"; note: string | null; by: string; byClient?: boolean; at: string; current: boolean; version: number | null; override: string[] | null; /** This approval was given on that version and carried to a copy of it; older servers omit it. */ carriedFrom?: number | null };
/** One blocker of a quality check: which check, and what it found. */
type QualityBlocker = { check: string; note: string };
/** A gate issue: a linked product (availability, price) or the post's offer. `overridable`: "Approve anyway" can cover it. */
type ProductIssue = { productId?: string; campaignId?: string; kind: "availability" | "price" | "offer"; message: string; refuses: boolean; overridable: boolean };
/** The post's campaign; times are brand wall-clock strings, `ends` null for a standing priority. */
type Campaign = { kind: "offer" | "campaign" | "priority"; name: string; offer: string | null; discountPercent: number | null; code: string | null; starts: string; ends: string | null; timeZone: string; withdrawn: boolean };
export type Release = {
  latestVersion: number | null;
  /** The latest draft's packageHash: decide's pin when the parent lists none (the reel page). Older servers omit it. */
  latestPackageHash?: string | null;
  approvalValid: boolean;
  /** This person can still send it back although it is approved or scheduled; null: not (any more). Older servers omit it. */
  sendBack?: SendBackAsk | null;
  /** Why this person can't approve the latest draft (they wrote it and someone else can approve), or null. Older servers omit it. */
  approveRefusal?: string | null;
  /** A person wrote the latest draft: its quality check is only advice. Older servers omit it. */
  checkOptional?: boolean;
  /**
   * What the quality check found on an agent's draft that failed it, for an approver to decide on (empty: blocked, no
   * named finding); null when there is no such decision here. Older servers omit it.
   */
  approvalBlockers?: QualityBlocker[] | null;
  /** This person may make an older version the main one now; older servers omit it. */
  canMakeMain?: boolean;
  /** The older versions made the main one again, newest first; older servers omit it. */
  mainVersions?: MainVersion[];
  /** The post's type changes (post, carousel, reel), newest first; older servers omit it. */
  typeChanges?: TypeChange[];
  /** `studio`: a reel made in the app; it posts its own video, so no link is asked. An older server sends none. */
  requirements: { provider: string | null; needsImage: boolean; minImages: number; maxImages: number; needsVideo: boolean; needsBoard: boolean; frames?: [number, number]; studio?: boolean };
  /** A story marked to be posted by hand, and when it is due. */
  byHand?: boolean;
  scheduledFor?: string | null;
  /** The link of a post someone posted by hand, once recorded. An older server sends none. */
  postUrl?: string | null;
  accounts: { id: string; displayName: string }[];
  boards?: Record<string, { id: string; name: string }[] | null>;
  /**
   * A YouTube post's or non-Studio reel's video (signed for an hour), so the approver watches what goes out; other
   * channels omit it. `hasVideo`: the draft names one (a null link then means it couldn't be shown); older servers omit it.
   */
  videoUrl?: string | null;
  hasVideo?: boolean;
  /** Facebook Reels are on here; missing: off. */
  facebookReels?: boolean;
  /** Facebook stories are on here; missing: off. */
  facebookStories?: boolean;
  /** A rewrite kept the earlier draft's video: approving asks to keep it (keepVideo) or a new one is chosen. */
  videoCarried?: boolean;
  /** A Pinterest Pin's planned board; older servers omit it. */
  plannedBoard?: { id: string; name: string } | null;
  /** The account a workflow planned the post for (the schedule step starts on it); older servers omit it. */
  plannedConnectionId?: string | null;
  decisions: Decision[];
  attempts: Attempt[];
  productIssues: ProductIssue[];
  campaign: Campaign | null;
  /** The planned date's zone (null: the browser's); older servers omit it. */
  date?: { timeZone: string | null };
  /** Where an approval sends it: the channel and the account auto-publish would use; older servers omit it. */
  goesOut?: { channel: string; account: string | null };
  /** Only for a copy of a workflow with several accounts on this network. */
  copyFor?: CopyFor;
  /** Whether it could go out now, and every reason it can't (the server's words); older servers omit it. */
  readiness?: Readiness;
  /** Pictures people took off the draft (who, which, from which version to which), newest first; older servers omit it. */
  photoRemovals?: PhotoRemoval[];
  /** The text as the publisher sends it (a Pin: with its title and link); null without a draft; older servers omit it. */
  posted?: { text: string; title?: string; link?: string | null } | null;
  /** The draft's products for the drawer's cards (up to 10); older servers omit it. */
  products?: ProductCardData[];
  /** The posts made together with it on other channels; older servers omit it. */
  alsoOn?: AlsoOnPost[];
  /** An X post's own: Premium, the "Made with AI" label, the month's cost. Absent on other channels and from older servers. */
  x?: XPostView;
};
type PhotoRemoval = { by: string; pictures: number[]; from: number | null; to: number | null; at: string };
/** "Asha took picture 2 off (v1 → v2)". */
const removalText = (r: PhotoRemoval) => `${r.by} took ${r.pictures.length === 1 ? `picture ${r.pictures[0]}` : `pictures ${r.pictures.join(", ")}`} off${r.from && r.to ? ` (v${r.from} → v${r.to})` : ""}`;

const CAMPAIGN_KIND = { offer: "Offer", campaign: "Campaign", priority: "Priority" } as const;
/** "Offer: Black Friday · -20 % · 2026-11-27 08:00 – 2026-11-30 20:00 (Paris)" or "Priority: Oak dining". */
function campaignLine(c: Campaign) {
  const head = `${CAMPAIGN_KIND[c.kind]}: ${c.name}`;
  if (c.withdrawn) return `${head} (withdrawn)`;
  return [head, c.discountPercent ? `-${c.discountPercent} %` : null, c.code, c.ends ? `${c.starts} – ${c.ends} (${zoneCity(c.timeZone)})` : null].filter(Boolean).join(" · ");
}
/** The post view as the release panel reads it (useJob's pick; the drawer shares the same read). */
export const asRelease = (d: Release) => d;
/** Follow a post that is going out right now (due within a minute, or up to 10 minutes overdue) until it is out. */
const notGoingOut = (d: Release) =>
  !d.attempts.some((a) => {
    const due = new Date(a.runAt).getTime() - Date.now();
    return a.status === "PUBLISHING" || (a.status === "SCHEDULED" && due < 60_000 && due > -10 * 60_000);
  });
const SELECT_CLASS = "h-11 rounded-control border border-control bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const RECONNECT = "connection.reconnect";
const X_MONTH_LIMIT = "x.monthLimit";
/** The server refused an approval or a booking: the "Made with AI" label isn't the one the person was shown (shownLabel). */
const X_LABEL_CHANGED = "x.labelChanged";
/** The label on screen, sent with an approval and a booking of an X post with pictures; nothing for any other post. */
const shownLabel = (d: Release) => (d.x?.madeWithAi ? { shownMadeWithAi: d.x.madeWithAi.value } : {});
const PINTEREST_TRIAL = "pinterest.trialAccess";
/**
 * The brand's zone for everything in this panel: the post view's (polled, so a zone changed in Settings shows here at
 * once), else the time-zone read (review L2), as PostDateRow decides it. `ready`: dates can be typed and shown in it (a
 * zone this browser can't format is not).
 */
export function panelZone(data: Pick<Release, "date"> | null, times: BrandTimes): { zone: string; ready: boolean } {
  const sent = data?.date?.timeZone ?? null;
  const usable = sent ? usableZone(sent) : null;
  return { zone: usable ?? times.zone ?? times.viewer, ready: sent ? !!usable : times.zone !== undefined && !times.failed };
}


/**
 * Approve the exact draft shown above, then publish or schedule it, with a full history. `approveFirst`: one press
 * approves a version awaiting approval and then publishes it (the reel page; the phone does the same).
 */
export function ReleasePanel({ base, id, status, version, packageHash: listedHash, editing = false, altEditing = false, ownSaveFrom = null, qualityBlocked, perms, onChanged, approveFirst = false, channel, pinLink, photos, draftBody, previewOwnsMedia = false, mediaReady = true, className }: { base: string; id: string; status: string; version: number | null; /** The latest draft's packageHash as listed (older servers send none): Approve pins it with the version. */ packageHash?: string | null; /** The draft editor is open: nothing can be approved or published until it closes (the forms are hidden, not unmounted; nothing in the footer), and choosing a video (which would save over it) waits. */ editing?: boolean; /** The drawer's alt text is open: Approve hides until it closes, but its forms stay mounted (hidden) so a typed note or the publish choices survive. */ altEditing?: boolean; /** The version this person's last own save in the drawer (alt text, pictures) was made against: Approve moves its pin to the version that save made. */ ownSaveFrom?: number | null; qualityBlocked: boolean; perms: readonly string[]; onChanged: () => void; approveFirst?: boolean; /** The post's channel, for the limits of one posted by hand (approvalStop). */ channel?: string; /** A Pinterest pin's destination, so the approver sees where it leads. */ pinLink?: string | null; /** The draft's own pictures (key and signed preview): publishing starts with them, as the phone and auto-publish do. */ photos?: readonly { key: string; previewUrl: string }[]; /** The latest draft's text and pictures: pictures a short carousel lacks are added to it as a new draft (addPhotosEdit). */ draftBody?: Parameters<typeof addPhotosEdit>[1];  /** The post drawer: its Preview shows the pictures and video and adds pictures, so this panel doesn't repeat them. */ previewOwnsMedia?: boolean; /** Every picture of the draft under review rendered (the drawer's Preview): Approve waits until it has. */ mediaReady?: boolean; /** Overrides the card look (the post inspector lays it flat). */ className?: string }) {
  const url = `${base}/content/${encodeURIComponent(id)}`;
  const times = useBrandTimes(base);
  const { data, failed: loadError, slow, reload } = useJob(url, { pick: asRelease, done: notGoingOut, intervals: JOB_INTERVALS.publishing, capMs: 600_000 });
  // The hook's own mount poll is the first fetch; only a real change of status or version needs a fresh one.
  const seen = useRef(`${status}:${version}`);
  useEffect(() => {
    const now = `${status}:${version}`;
    if (seen.current === now) return;
    seen.current = now;
    void reload();
  }, [status, version, reload]);

  // A post that isn't going out isn't polled, so one opened before shows what was read then. On X the label, the month's
  // cost and the stops change without a new version or status: read it again once.
  const opened = useRef("");
  useEffect(() => {
    if (opened.current === url) return;
    opened.current = url;
    if (data?.x && notGoingOut(data)) void reload();
  }, [url, data, reload]);

  // A post that was going out has gone out (or stopped): the parent's status follows now, not on its next read.
  const goingOut = data ? !notGoingOut(data) : false;
  const wasGoingOut = useRef(goingOut);
  useEffect(() => {
    if (wasGoingOut.current && !goingOut) onChanged();
    wasGoingOut.current = goingOut;
  }, [goingOut, onChanged]);

  // The version this person's "make main" was pressed on: the copy it saved is their own, so Approve moves to it.
  const [madeOn, setMadeOn] = useState<{ id: string; from: number } | null>(null);
  async function makeMain(latest: number, from: number): Promise<MadeMain | undefined> {
    const { madeMain } = await request<Release & { madeMain?: MadeMain }>(url, { method: "POST", body: JSON.stringify(makeMainCall(latest, from)) });
    setMadeOn({ id, from: latest });
    // Not awaited: the copy is saved, so a slow read mustn't hold the dialog open.
    void reload();
    onChanged();
    return madeMain;
  }

  // What the last answer warned about (the account's login ends before the post goes out), held here since the form that
  // booked it goes away. Until the next action, and only while that booking stands: moved, sent or cancelled (also by
  // someone else), it no longer holds. Older servers send none.
  const [warned, setWarned] = useState<{ id: string; runAt?: string; list: PostDateWarning[] } | null>(null);
  const booked = (d: Pick<Release, "attempts">) => d.attempts.find((a) => a.status === "SCHEDULED")?.runAt;
  // An approved or scheduled post this person just sent back: what happens now, until their next action or a new draft.
  const [sent, setSent] = useState<{ id: string; version: number | null; how: SentBack } | null>(null);
  const post = async (body: Record<string, unknown>) => {
    const res = await request<Release & { warnings?: PostDateWarning[]; sentBack?: SentBack }>(url, { method: "POST", body: JSON.stringify(body) });
    setSent(res.sentBack && data?.sendBack ? { id, version: data.latestVersion, how: res.sentBack } : null);
    setWarned(res.warnings?.length ? { id, runAt: booked(res), list: res.warnings } : null);
    return res;
  };

  // The post whose "Made with AI" label is being saved: Approve and Publish wait, or it could go out with the old one.
  const [labelSaving, setLabelSaving] = useState<string | null>(null);
  // Shorter texts typed for X posts (ShortenToPost) and not saved yet, one for each post and draft: kept when the box
  // goes, and never replaced by one typed for another draft.
  const [shorter, setShorter] = useState<{ id: string; version: number; text: string }[]>([]);
  const keepShorter = (of: number, text: string | null) =>
    setShorter((all) => [...all.filter((s) => s.id !== id || s.version !== of), ...(text === null ? [] : [{ id, version: of, text }])]);
  async function setLabel(value: boolean) {
    setLabelSaving(id);
    try {
      // The answer is the post as it is now: a second read that failed would put the old label back.
      putShared(url, await post({ action: "madeWithAi", value }));
      onChanged();
    } finally {
      setLabelSaving((saving) => (saving === id ? null : saving));
    }
  }

  async function act(body: Record<string, unknown>) {
    try {
      await post(body);
    } catch (e) {
      // Show the label it has now beside the refusal; a post scheduled meanwhile asks about its schedule, one that
      // can't be sent back any more says so.
      if (e instanceof ApiError && (e.code === X_LABEL_CHANGED || e.code === "approval.scheduled" || (e.status === 409 && body.verdict === "CHANGES_REQUESTED"))) await reload();
      throw e;
    }
    await reload();
    // The post's status lives in the parent's list: refresh it now, not on its next poll.
    onChanged();
  }

  // Approve (when awaiting approval) then publish, in order. One read of each afterwards, also after an error; the
  // status this leaves is noted first, so the status effect above doesn't read the release again for it.
  // `pin`: the draft the form showed when it opened. A newer one that arrived since holds the call (heldFor): the person
  // shows it first, as with Approve.
  async function approveAndPublish(body: Record<string, unknown>, pin: ApprovalPin) {
    const held = heldFor(pin, { version: version!, packageHash });
    if (held) throw new ApiError(409, held, "approval.stale");
    let reached = status;
    try {
      for (const call of publishCalls(pin.version, status, body, pin.packageHash, data?.scheduledFor ?? null)) {
        await post(call);
        reached = call.action === "decide" ? "APPROVED" : "SCHEDULED";
      }
    } finally {
      seen.current = `${reached}:${version}`;
      await reload();
      onChanged();
    }
  }

  if (!data) {
    return (
      <section className={cn("flex flex-wrap items-center gap-2 rounded-xl border border-border p-4 text-sm text-muted-foreground", className)}>
        {loadError ? (
          <>
            Couldn&rsquo;t load approval and publishing.
            <Button size="sm" variant="outline" onClick={() => void reload()}>Try again</Button>
          </>
        ) : (
          "Loading approval…"
        )}
      </section>
    );
  }
  // The hash every decide sends: the parent's listed one, else this release state's when it is for the same version.
  const packageHash = listedHash ?? (data.latestVersion === version ? data.latestPackageHash : undefined);
  const canApprove = perms.includes("content.approve");
  const canPublish = perms.includes("publish.execute");
  // The channel is switched off here (a Facebook Reel or story): the server would refuse to publish or schedule it.
  const off = data.readiness?.blockers.find((b) => b.code === "off")?.message;
  // Adding pictures is an edit (content.create, as the server checks): a new draft that needs Quality and approval again.
  const addPhotos = perms.includes("content.create") && draftBody && version !== null ? (added: string[]) => act(addPhotosEdit(version, draftBody, added, data.requirements.provider)) : undefined;
  // Counted from the draft's keys (a preview that failed to sign still counts); without them, from the previews.
  const counted = draftPictureCount(data.requirements.provider, draftBody?.photoKeys ?? (photos ?? []).map((p) => p.key));
  // LinkedIn and X, with or without an account (its posts can still be put up by hand): people who can download copy the
  // approved text and pictures (content package).
  const canConnect = perms.includes("integrations.manage");
  const manual = (!data.requirements.provider || namesAccount(data.requirements.provider)) && perms.includes("content.download");
  // A text too long for an X account without Premium, shortened here: a new draft, as any edit.
  const typed = shorter.filter((s) => s.id === id);
  const canShortenIt = perms.includes("content.create") && draftBody && version !== null && data.latestVersion === version && data.x?.needsPremium && data.posted;
  const shorten = canShortenIt ? (
    <ShortenToPost
      key={version}
      base={base}
      version={version}
      posted={data.posted!.text}
      typed={typed.find((s) => s.version === version)?.text ?? null}
      onType={(text) => keepShorter(version, text)}
      onSave={async (text) => {
        await post(postedTextEdit(version, draftBody, text));
        keepShorter(version, null);
        await reload();
        onChanged();
        focusPanel();
      }}
    />
  ) : undefined;
  const short = photoShortfall({ photoCount: counted.usable, minImages: data.requirements.minImages, maxImages: data.requirements.maxImages });
  // "Approve anyway" past a product issue vouches for product data too (rules.approve).
  const canOverride = canApprove && perms.includes("rules.approve");
  // An agent's draft that failed its quality check: an approver decides on it here (read for this version only).
  const quality = status === "DRAFT_REVIEW" && data.latestVersion === version ? data.approvalBlockers ?? null : null;
  const issues = quality || ["AWAITING_APPROVAL", "APPROVED", "SCHEDULED"].includes(status) ? data.productIssues : [];
  const refused = issues.some((i) => i.refuses);
  const allOverridable = issues.every((i) => !i.refuses || i.overridable);
  // A studio reel's approval never books a post of its own (on the first account, at an old time): publishing does that.
  const noAutoPublish = data.requirements.studio ? { noAutoPublish: true } : {};
  // A non-Studio reel's video is part of its draft: a person who can edit chooses a verified clip, which saves a new
  // version (videoEdit) that goes through Quality and approval again. Never a link at publish time.
  const reelVideo = data.requirements.needsVideo && !data.requirements.studio;
  const chooseVideo = reelVideo && perms.includes("content.create") && draftBody && version !== null && EDITABLE.includes(status) ? (key: string) => act(videoEdit(version, draftBody, key)) : undefined;
  const carried = reelVideo && !!data.videoCarried;
  // The form sends the version and packageHash it pinned when it opened (decideCall), not the latest.
  // Pictures taken off this version on its way here: the approval says so (owner, 2026-12-03).
  const removals = (data.photoRemovals ?? []).filter((r) => r.to === version);
  // An approval also sends the planned date it was shown (seenScheduledFor): changed since, the server refuses it (409
  // approval.dateChanged) and the form explains, with Override for people with content.approveDateChange. Dates there
  // read in the brand's zone, the viewer's own beside it.
  const pz = panelZone(data, times);
  const dateCheck = { zone: pz.zone, viewer: times.viewer, canOverride: perms.includes("content.approveDateChange"), reload: async () => { await reload(); onChanged(); } };
  // The draft or the alt text is open: the forms stay mounted but hidden and inert, and ApproveForm puts nothing in
  // the peek's footer (a portal, outside the hidden wrapper).
  const suspended = editing || altEditing;
  // Read for this version only, as `quality` is.
  const stop = data.latestVersion === version ? approvalStop(data, channel, draftBody?.caption) : null;
  const decideProps = { suspended, stop, waiting: labelSaving === id, version: version!, packageHash, ownSaveFrom: Math.max(ownSaveFrom ?? 0, madeOn?.id === id ? madeOn.from : 0) || null, issues, canOverride, carriedVideo: carried, removals, unseen: mediaReady ? null : "Every picture has to show before you approve: see Preview.", dateCheck, onDecide: (pin: ApprovalPin, verdict: Decision["verdict"], note: string, extra: object) => act(decideCall(pin, verdict, note, { ...(verdict === "APPROVED" ? { ...noAutoPublish, seenScheduledFor: data.scheduledFor ?? null } : {}), ...(verdict === "APPROVED" ? shownLabel(data) : {}), ...extra })).then(focusPanel) };

  return (
    <section aria-labelledby="release-h" className={cn("flex flex-col gap-4 rounded-xl border border-border p-4", className)}>
      <h2 id="release-h" data-review tabIndex={-1} className="text-sm font-semibold focus-visible:outline-none">Approval and publishing</h2>
      {data.campaign && <p className="text-sm">{campaignLine(data.campaign)}</p>}
      {pinLink && <p className="break-all text-sm"><span className="text-muted-foreground">This pin leads to</span> {pinLink}</p>}
      {data.videoUrl !== undefined && !previewOwnsMedia && (
        data.videoUrl ? (
          <video src={data.videoUrl} controls playsInline preload="metadata" className="max-h-80 w-full rounded-lg border border-border bg-black" aria-label="The video this post uploads" />
        ) : reelVideo && data.hasVideo === false ? (
          <p className="text-sm text-muted-foreground">This reel has no video yet.</p>
        ) : (
          <p className="text-sm text-destructive">{reelVideo ? "This reel’s video can’t be shown. Choose it again below." : "This post’s video can’t be shown. Make the post again from its video."}</p>
        )
      )}
      {carried && data.videoUrl && <p className="text-sm">The rewrite kept the earlier draft&rsquo;s video. Keep it when you approve, or choose a new video.</p>}
      {chooseVideo && <ReelVideo base={base} limits={reelUploadText(channel)} checkOptional={data.checkOptional} version={version!} hasVideo={data.hasVideo !== false} carried={carried} editing={editing ? "draft" : altEditing ? "alt" : null} onChosen={chooseVideo} />}
      {data.requirements.needsBoard && <PlannedBoard data={data} canEdit={perms.includes("content.create") && EDITABLE.includes(status)} onSet={(board) => act({ action: "planBoard", board })} />}
      {data.x?.madeWithAi && <MadeWithAi key={`ai-${id}`} label={data.x.madeWithAi} hint={status === "SCHEDULED" && canApprove ? "Cancel the schedule first to change this." : status === "APPROVED" && canPublish && !canApprove ? "Only someone who approves posts can change this now." : null} byHand={!data.requirements.provider} onSet={setLabel} />}
      {quality && <p className="text-sm">The quality check found problems in v{version}. Nothing goes out until someone decides.</p>}
      {issues.length + (quality?.length ?? 0) > 0 && (
        <ul aria-label="Issues" className="flex flex-col gap-1 rounded-lg border border-border p-3 text-sm">
          {quality?.map((b, n) => (
            <li key={`quality-${n}`} className="flex items-start gap-2 text-destructive">
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 break-words"><span className="font-medium">{b.check}:</span> {b.note}</span>
            </li>
          ))}
          {issues.map((i) => (
            <li key={(i.productId ?? i.campaignId) + i.kind + i.message} className={cn("flex items-start gap-2", i.refuses ? "text-destructive" : "text-muted-foreground")}>
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {i.message}
              {!i.refuses && i.overridable && " (approved anyway)"}
            </li>
          ))}
        </ul>
      )}
      {pz.ready && plannedNotBooked(status, data) && <PlannedNotBooked scheduledFor={data.scheduledFor!} zone={pz.zone} viewer={times.viewer} canPublish={canPublish} broken={accountsBroken(data) ? PROVIDER_NAME[data.requirements.provider!] : undefined} />}
      {/* While the draft or the alt text is being edited, nothing here signs off or sends the version under it: the forms
          are hidden, not unmounted, and nothing is in the footer. The reel page passes approveFirst; the Overview doesn't. */}
      {editing ? (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          Finish or cancel your edit to approve.
        </p>
      ) : altEditing && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          Finish or cancel your alt text to approve.
        </p>
      )}
      {/* One tree either way: the forms keep what was typed and come back as they were when the editor closes. */}
      <div hidden={suspended} inert={suspended} className={suspended ? undefined : "contents"}>
      {approveFirst && !refused && version !== null && (status === "AWAITING_APPROVAL" || (status === "APPROVED" && data.approvalValid)) ? (
        // A blocking check: the page says why above, and there is no form.
        qualityBlocked ? null : (status === "APPROVED" || canApprove) && canPublish ? (
          <PublishForm canConnect={canConnect} onReload={reload} base={base} data={data} photos={photos} counted={counted} addPhotos={addPhotos} version={version} packageHash={packageHash} approving={status === "AWAITING_APPROVAL"} onPublish={approveAndPublish} previewOwnsMedia={previewOwnsMedia} photoKeys={draftBody?.photoKeys} />
        ) : (
          <p className="text-sm text-muted-foreground">
            {canPublish ? "Your role can't approve reels, so it can't publish this one." : "Your role can't publish reels. Someone who can publish will post it."}
          </p>
        )
      ) : quality && version !== null && canApprove ? (
        <ApproveForm {...decideProps} blocked={false} quality ownDraft={data.approveRefusal ?? null} summary={approvalSummary(version, data, times.viewer, false)} />
      ) : status === "AWAITING_APPROVAL" && version !== null ? (
        canApprove ? (
          <ApproveForm {...decideProps} blocked={qualityBlocked} ownDraft={data.approveRefusal ?? null} summary={approvalSummary(version, data, times.viewer)} />
        ) : (
          <p className="text-sm text-muted-foreground">Waiting for a brand approver to sign off draft v{version}.</p>
        )
      ) : status === "APPROVED" && data.approvalValid && refused ? (
        canApprove ? (
          <ApproveForm {...decideProps} blocked={false} ownDraft={data.approveRefusal ?? null} summary={approvalSummary(version!, data, times.viewer)} approved />
        ) : (
          <p className="text-sm text-muted-foreground">An issue stops this post. An approver needs to look at it.</p>
        )
      ) : status === "SCHEDULED" && refused && data.sendBack && !(canPublish && allOverridable) ? null
      // "Cancel the schedule, then …" for those without Request changes below, and for "approve anyway", which needs it.
      : status === "SCHEDULED" && refused ? (
        <p className="text-sm text-muted-foreground">
          {canPublish && data.attempts.some((a) => a.status === "SCHEDULED")
            ? allOverridable ? "Cancel the schedule, then approve anyway or request changes." : "Cancel the schedule, then request changes."
            : "An issue stops this post. An approver or publisher needs to look at it."}
        </p>
      ) : status === "APPROVED" && data.approvalValid && off ? (
        <>
          <p className="text-sm text-muted-foreground">Approved. {off}{canPublish && " You can post it by hand and mark it here."}</p>
          {!canPublish && data.byHand && data.scheduledFor && <p className="text-sm text-muted-foreground">Post by hand · {times.fmt(data.scheduledFor)}</p>}
          {data.requirements.frames ? (
            canPublish ? <StoryByHand heading="Post it by hand" channel={channel} base={base} id={id} data={data} canDownload={perms.includes("content.download")} onAct={act} />
              : perms.includes("content.download") && <DownloadFrames base={base} id={id} />
          ) : canPublish && <PostedByHand studio={!!data.requirements.studio} onAct={act} />}
        </>
      ) : status === "APPROVED" && data.approvalValid && data.requirements.frames ? (
        canPublish ? (
          <>
            <PublishForm canConnect={canConnect} onReload={reload} base={base} data={data} photos={photos} counted={counted} addPhotos={addPhotos} version={version!} approving={false} onPublish={(b) => act({ action: "publish", version, ...b })} previewOwnsMedia={previewOwnsMedia} photoKeys={draftBody?.photoKeys} />
            <StoryByHand channel={channel} base={base} id={id} data={data} canDownload={perms.includes("content.download")} onAct={act} />
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {data.byHand && data.scheduledFor ? `Approved. Post by hand · ${times.fmt(data.scheduledFor)}.` : "Approved. Someone who can publish will post it."}
            </p>
            {perms.includes("content.download") && <DownloadFrames base={base} id={id} />}
          </>
        )
      ) : status === "APPROVED" && data.approvalValid ? (
        canPublish ? (
          <>
            <PublishForm canConnect={canConnect} onReload={reload} waiting={labelSaving === id} shorten={shorten} base={base} data={data} photos={photos} counted={counted} addPhotos={addPhotos} version={version!} approving={false} onPublish={(b) => act({ action: "publish", version, ...b })} previewOwnsMedia={previewOwnsMedia} photoKeys={draftBody?.photoKeys} />
            {manual && <ManualPostTools base={base} id={id} hasPictures={counted.all > 0} />}
            {data.x?.madeWithAi?.value && <TickOnX />}
            <PostedByHand studio={!!data.requirements.studio} onAct={act} />
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">Approved. Someone who can publish will post it.</p>
            {manual && <ManualPostTools base={base} id={id} hasPictures={counted.all > 0} />}
            {manual && data.x?.madeWithAi?.value && <TickOnX />}
            {/* An editor who can't publish can still add the pictures a short carousel lacks. */}
            {short > 0 && version !== null && !previewOwnsMedia && <AddPictures base={base} checkOptional={data.checkOptional} requirements={data.requirements} counted={counted} version={version} addPhotos={addPhotos} />}
          </>
        )
      ) : status === "APPROVED" ? (
        <p className="text-sm text-muted-foreground">The approved draft has changed since. The latest version needs a fresh approval.</p>
      ) : status === "DRAFT_REVIEW" || status === "PLANNED" || status === "BRIEF_READY" ? (
        // Just approved (anyway): the parent's status follows on its next read, so there is nothing to say yet.
        data.approvalValid ? null : (
          <p className="text-sm text-muted-foreground">
            {reviewText(data, version, qualityBlocked)}
          </p>
        )
      ) : status === "REJECTED" ? (
        <p className="text-sm text-muted-foreground">Rejected.{channel !== "FACEBOOK_STORY" && " Editing the draft sends it back through review."}</p>
      ) : null}
      </div>
      {/* Where an issue stops an approved post, its form above has Request changes already. */}
      {version !== null && data.sendBack !== undefined && !(status === "APPROVED" && refused && canApprove) && (
        <SendBack
          key={`back-${id}`}
          ask={data.latestVersion === version ? data.sendBack : null}
          booked={data.attempts.find((a) => a.status === "SCHEDULED")}
          zones={{ brand: pz.zone, viewer: times.viewer }}
          copies={(data.alsoOn ?? []).map((p) => p.channel)}
          hidden={suspended}
          onSend={(note, from) => act(decideCall({ version, packageHash }, "CHANGES_REQUESTED", note, from === "scheduled" ? { cancelSchedule: true } : {}))}
          onSent={focusPanel}
        />
      )}
      {sent?.id === id && sent.version === data.latestVersion && !data.sendBack && <p role="status" className="rounded-xl bg-muted px-4 py-3 text-sm">{sentBackText(sent.how, perms.includes("content.create"))}</p>}
      {typed.filter((s) => !(s.version === version && shorten && status === "APPROVED" && data.approvalValid && !refused)).map((s) => <UnsavedShorter key={s.version} text={s.text} onRemove={() => { keepShorter(s.version, null); focusPanel(); }} />)}
      {warned?.id === id && warned.runAt && warned.runAt === booked(data) && <WarningLines warnings={warned.list} />}
      {status === "PUBLISHED" && safeHttpUrl(data.postUrl) && (
        <a href={safeHttpUrl(data.postUrl)!.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium underline-offset-2 hover:underline">
          Posted by hand <ExternalLink aria-hidden className="size-3.5" />
        </a>
      )}
      <History key={id} canConnect={canConnect} url={url} fmt={times.fmt} data={data} removals={data.photoRemovals ?? []} canPublish={canPublish} onSettle={(attemptId, action, link) => act({ action, attemptId, ...(link ? { url: link } : {}) })} onAct={act} onMakeMain={!suspended && data.canMakeMain ? makeMain : undefined} />
      {slow && <p className="text-sm text-muted-foreground">Still not confirmed. Check the account to see whether it posted.</p>}
    </section>
  );
}

/**
 * Why a post in review has no decision form for this person. Only where the server says who decides (approvalBlockers,
 * not a studio reel or a story); else the older line.
 */
function reviewText(data: Release, version: number | null, qualityBlocked: boolean): string {
  const last = data.decisions[0];
  if (version !== null && data.approvalBlockers !== undefined && !data.requirements.studio && !data.requirements.frames) {
    if (data.approvalBlockers) return "An approver decides whether it can go out anyway. A new draft is checked again.";
    if (last?.verdict === "CHANGES_REQUESTED" && last.version === version) return `Changes were asked for on v${version}. The next version comes back here.`;
    if (!qualityBlocked) return `v${version} is being checked. You can decide once the quality check is done.`;
  }
  return qualityBlocked ? "A new draft goes back to the approver once the quality problems are fixed." : "Approval opens once a draft passes the quality check.";
}

/** After a decision its buttons go away: focus moves to the panel's heading instead of being lost, without scrolling. */
const focusPanel = () => document.getElementById("release-h")?.focus({ preventScroll: true });

/**
 * quality: an agent's draft that failed its quality check (its blockers are listed above the form): no plain approve,
 * only "Approve anyway" for those who may, with a note.
 * approved: the post is already approved but an issue now stops it (only "Approve anyway" or "Request changes").
 * ownDraft: the server's reason this person can't approve (they wrote the draft): both approve buttons stay off and the
 * reason shows first; changes and reject stay open.
 */
function ApproveForm({ suspended = false, waiting = false, version, packageHash, ownSaveFrom = null, blocked, issues, quality = false, canOverride, ownDraft, stop = null, approved = false, summary, carriedVideo = false, removals = [], unseen = null, dateCheck, onDecide }: { /** The draft or the alt text is open: the form stays mounted (its note kept) but puts no actions in the footer. */ suspended?: boolean; /** The AI label is being saved: no approval until it is. */ waiting?: boolean; /** Pictures taken off on the way to this version (photoRemovals). */ removals?: PhotoRemoval[]; /** Why the draft can't be approved yet: a picture of it didn't render. */ unseen?: string | null; /** The approval's date check: the brand's zone dates are shown in (the viewer's beside it), whether this person may Override, and a reload. */ dateCheck?: { zone: string; viewer: string; canOverride: boolean; reload: () => Promise<void> }; version: number; /** See ReleasePanel. */ ownSaveFrom?: number | null; /** The latest draft's, as listed; pinned with the version at mount. */ packageHash?: string | null; blocked: boolean; issues: ProductIssue[]; quality?: boolean; canOverride: boolean; ownDraft: string | null; /** Why nobody can approve it as it is, not even anyway (approvalStop). */ stop?: string | null; approved?: boolean; /** The latest version's video was carried over by a rewrite: approving needs "Keep this video" ticked (decide's keepVideo). */ carriedVideo?: boolean; /** "You're approving v2 to go out …" (approvalSummary). */ summary?: string; onDecide: (pin: ApprovalPin, v: Decision["verdict"], note: string, extra: object) => Promise<void> }) {
  // An issue only a rewrite fixes (a wrong price, a changed or withdrawn offer): the note starts with what to fix.
  // Fixed at mount (and at "Show vN"): a poll that changes the issues mustn't make an untouched note count as unsaved.
  const [startNote, setStartNote] = useState(() => issueNote(issues));
  // The draft this form signs off: the one shown when it opened. A newer one arriving while it stays open (a poll that
  // skipped DRAFT_REVIEW) is announced, and Approve stays off until the person shows it, which pins it instead.
  const [pin, setPin] = useState<ApprovalPin>(() => ({ version, packageHash }));
  const [note, setNote] = useState(startNote);
  const [pending, setPending] = useState<Decision["verdict"] | "OVERRIDE" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmReject, setConfirmReject] = useState(false);
  // The server refused the approval because the post's date changed since it was shown (approval.dateChanged).
  // `extra`: what that approval sent (an "approve anyway", Keep this video), sent again with the Override.
  const [dateChanged, setDateChanged] = useState<{ change: DateChanged; extra: object } | null>(null);
  // This person's own save on top of the pinned draft: pin what it made rather than ask them to show their own change.
  // Their save made a new version that needs a fresh decision (owner, 2026-12-07): the note typed for the old one goes,
  // and, as at "Show vN", an armed reject and a date refusal for the old version go too. Cancel keeps the note (the
  // form stays mounted while an editor is open).
  if (ownSaveOnPin(pin, { version, packageHash }, ownSaveFrom)) {
    setPin({ version, packageHash });
    setNote("");
    setConfirmReject(false);
    setDateChanged(null);
  }
  const arrived = arrivedSince(pin, { version, packageHash });
  const noteRef = useRef<HTMLTextAreaElement>(null);
  // A note the person typed (or edited from the prefilled one) is lost on leaving.
  useUnsavedGuard(note.trim() !== "" && note !== startNote);
  const refused = issues.some((i) => i.refuses);
  const unavailable = issues.some((i) => i.refuses && i.kind === "availability");
  const wrongPrice = issues.some((i) => i.refuses && i.kind === "price");
  // Only what the server marks overridable (availability, an ended offer) can be approved past; anything else needs a
  // rewrite (decide refuses the override).
  const overrideShown = canOverride && (refused || quality) && issues.every((i) => !i.refuses || i.overridable);
  // This person may sign it off at all: not their own draft, nor a failed check they can't approve past.
  const signs = !ownDraft && (!quality || overrideShown);
  // "Suggest another product" starts ticked when a product is unavailable; null = not touched yet.
  const [switchPick, setSwitchPick] = useState<boolean | null>(null);
  const switchProducts = switchPick ?? unavailable;
  // "Keep this video" is ticked for the pinned draft only: showing a newer one clears it, and a tick never counts for a
  // draft other than the one it was given for (keepsVideo).
  const [keptFor, setKeptFor] = useState<ApprovalPin | null>(null);
  const keepVideo = keepsVideo(keptFor, pin);
  const videoOpen = !carriedVideo || keepVideo;
  const notSeen = unseen ?? (videoOpen ? null : "Tick “Keep this video”, or choose a new video above.");
  const primaryOff = pending !== null || waiting || blocked || !!stop || !!ownDraft || !!notSeen || arrived !== null;
  const keep = carriedVideo && keepVideo ? { keepVideo: true } : {};

  async function run(verdict: Decision["verdict"] | "OVERRIDE") {
    if (verdict !== "APPROVED" && !note.trim()) {
      setError(verdict === "OVERRIDE" ? "Say why it can go out anyway." : "Write what needs to change, so the team knows what to fix.");
      noteRef.current?.focus();
      return;
    }
    // Rejecting stops the post; ask once more.
    if (verdict === "REJECTED" && !confirmReject) return setConfirmReject(true);
    setConfirmReject(false);
    setPending(verdict);
    setError(null);
    try {
      if (verdict === "OVERRIDE") await onDecide(pin, "APPROVED", note, { override: true, ...keep });
      else await onDecide(pin, verdict, note, verdict === "CHANGES_REQUESTED" && issues.length ? { switchProducts } : verdict === "APPROVED" ? keep : {});
      setNote("");
      setSwitchPick(null);
    } catch (e) {
      const changed = dateChangedOf(e);
      if (changed && dateCheck) return setDateChanged({ change: changed, extra: verdict === "OVERRIDE" ? { override: true, ...keep } : keep });
      setError(errorMessage(e));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {ownDraft && (
        <p id="own-draft" className="flex items-start gap-2 text-sm">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>{ownDraft}.</span>
        </p>
      )}
      {signs && arrived === null && summary && <p data-testid="approval-summary" className="text-sm font-medium">{summary}</p>}
      {removals.length > 0 && (
        <ul aria-label="Pictures removed" className="flex flex-col gap-1 text-sm">
          {removals.map((r) => <li key={r.at} className="flex items-start gap-2"><Info aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />{removalText(r)}.</li>)}
        </ul>
      )}
      {/* Someone who can't approve isn't signing anything off. */}
      {signs && arrived === null && (
        <p className="flex items-start gap-2 text-sm">
          <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>
            You&rsquo;re signing off <span className="font-medium">draft v{pin.version} exactly as shown above</span>. If anyone edits it later, the new version needs its own approval.
          </span>
        </p>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="approval-note" className="text-sm font-medium">
          Note
        </label>
        <p id="approval-note-help" className="text-xs text-muted-foreground">{overrideShown ? "Needed to approve anyway, request changes or reject." : "Needed to request changes or reject."}</p>
        <Textarea id="approval-note" ref={noteRef} value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={overrideShown ? 500 : 2000} aria-invalid={Boolean(error)} aria-describedby={error ? "approval-note-help approval-error" : "approval-note-help"} />
        {error && <p id="approval-error" role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      {dateCheck && (
        <DateChangedDialog
          change={suspended ? null : (dateChanged?.change ?? null)}
          zone={dateCheck.zone}
          viewer={dateCheck.viewer}
          canOverride={dateCheck.canOverride}
          onClose={() => setDateChanged(null)}
          onReload={dateCheck.reload}
          onOverride={async () => {
            if (!dateChanged) return;
            // Approves the date the dialog shows, not whatever it is by now: moved again meanwhile, the server refuses
            // once more and the dialog shows the newer date.
            try {
              await onDecide(pin, "APPROVED", note, { ...dateChanged.extra, dateOverride: true, overrideScheduledFor: dateChanged.change.now });
            } catch (e) {
              const again = dateChangedOf(e);
              if (again) setDateChanged({ change: again, extra: dateChanged.extra });
              throw e;
            }
            setNote("");
            setSwitchPick(null);
          }}
        />
      )}
      {carriedVideo && (
        <label className="flex min-h-11 w-fit items-center gap-2 text-sm">
          <input type="checkbox" checked={keepVideo} onChange={(e) => setKeptFor(e.target.checked ? pin : null)} className="size-4 accent-primary" />
          Keep this video with the rewritten draft
        </label>
      )}
      {issues.some((i) => i.kind !== "offer") && (
        <div className="flex flex-col gap-1">
          <label className="flex min-h-11 w-fit items-center gap-2 text-sm">
            <input type="checkbox" checked={switchProducts} onChange={(e) => setSwitchPick(e.target.checked)} className="size-4 accent-primary" />
            Suggest another product when requesting changes
          </label>
          {wrongPrice && <p className="text-xs text-muted-foreground">A price in the text is no longer right: request changes to fix it</p>}
          {!switchProducts && unavailable && <p className="text-xs text-muted-foreground">The product stays linked, so the post will still be refused</p>}
        </div>
      )}
      {/* In a peek, the actions sit in its sticky footer, always in view; their state and the note stay here. */}
      {!suspended && (
      <PeekSlot to="footer">
      {/* The note and the last row end clear of the assistant's floating button (AssistantFab). */}
      <div className="flex flex-col gap-2 pr-[max(0px,calc(var(--assistant-fab-w,0px)-1rem))] sm:pr-[max(0px,calc(var(--assistant-fab-w,0px)-0.5rem))]">
      {/* Beside the disabled Approve, so it is in view on a phone too (the footer stays on screen). */}
      <ArrivedBanner arrived={arrived} pinned={pin.version} onShow={() => {
        setPin({ version, packageHash });
        // The product choice, "Keep this video" and an armed reject don't carry over; a typed note does.
        const shown = afterShow(issues, { note, startNote });
        setStartNote(shown.startNote);
        setNote(shown.note);
        setSwitchPick(shown.switchPick);
        setKeptFor(shown.keptFor);
        setConfirmReject(shown.confirmReject);
        setError(null);
        showDraft();
      }} />
      <ApprovalBar
        primary={
          // With "Approve anyway" on offer, the plain approve (which would be refused) steps aside. The keys keep them two
          // buttons: focus on one never carries over to the other.
          overrideShown ? (
            <Button key="override" size="md" className={APPROVAL_PRIMARY} onClick={() => run("OVERRIDE")} disabled={primaryOff} aria-describedby={arrived !== null ? "arrived" : ownDraft ? "own-draft" : "override-why"}>
              <Check aria-hidden /> {pending === "OVERRIDE" ? "Approving…" : "Approve anyway"}
            </Button>
          ) : !approved && !quality ? (
            <Button key="approve" size="md" className={APPROVAL_PRIMARY} onClick={() => run("APPROVED")} disabled={primaryOff || refused} aria-describedby={arrived !== null ? "arrived" : ownDraft ? "own-draft" : stop || blocked || refused || notSeen ? "approve-why" : undefined}>
              <Check aria-hidden /> {pending === "APPROVED" ? "Approving…" : `Approve v${pin.version}`}
            </Button>
          ) : null
        }
        secondary={
          // Sending back or rejecting the pinned draft once a newer one arrived would only be refused: off until it is shown.
          <Button size="md" variant="outline" onClick={() => run("CHANGES_REQUESTED")} disabled={pending !== null || arrived !== null} aria-describedby={arrived !== null ? "arrived" : undefined}>
            <Undo2 aria-hidden /> {pending === "CHANGES_REQUESTED" ? "Sending…" : "Request changes"}
          </Button>
        }
        destructive={
          <>
            {!approved && (
              <Button size="md" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => run("REJECTED")} disabled={pending !== null || arrived !== null} aria-describedby={arrived !== null ? "arrived" : undefined}>
                <X aria-hidden /> {pending === "REJECTED" ? "Rejecting…" : confirmReject ? "Confirm: reject this post" : "Reject"}
              </Button>
            )}
            {confirmReject && pending === null && (
              <Button size="md" variant="ghost" onClick={() => setConfirmReject(false)}>
                Keep it
              </Button>
            )}
          </>
        }
        note={
          overrideShown ? (
            <p id="override-why" className="text-meta text-muted-foreground">{stop ?? notSeen ?? (quality ? "Approves with the problems above; your note is recorded. You schedule it yourself afterwards." : "Approves with the issue; your note is recorded.")}</p>
          ) : quality && !ownDraft ? (
            <p id="approve-why" className="text-meta text-muted-foreground">{canOverride ? "An issue above can’t be approved anyway: it needs a new draft." : "Your role can’t approve past a failed quality check."} You can request changes or reject.</p>
          ) : !approved && !ownDraft && (stop || blocked || refused || notSeen) ? (
            <p id="approve-why" className="text-meta text-muted-foreground">{blocked ? "Fix the quality blockers first." : stop ?? (refused ? "An issue stops this post." : notSeen)}</p>
          ) : null
        }
      />
      </div>
      </PeekSlot>
      )}
    </div>
  );
}

/**
 * "v3 arrived while you were reviewing": the decision stays off until the person shows the new draft (and so pins it).
 * The live region is always mounted (empty while nothing arrived) so screen readers announce the text when it appears;
 * it is visually hidden and out of the layout (no gap in the form), and the visible box repeats it for sighted people.
 */
export function ArrivedBanner({ arrived, pinned, onShow }: { arrived: number | null; pinned: number; onShow: () => void }) {
  const text = arrived === null ? "" : `v${arrived} arrived while you were reviewing v${pinned}. Look at it before you decide.`;
  return (
    <>
      <p id="arrived" role="status" aria-live="polite" className="sr-only">{text}</p>
      {arrived !== null && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted p-3 text-sm">
          <CircleAlert aria-hidden className="size-4 shrink-0 text-primary" />
          <span aria-hidden className="min-w-0 flex-1">
            <span className="font-medium">v{arrived} arrived while you were reviewing</span> v{pinned}. Look at it before you decide.
          </span>
          <Button size="sm" variant="outline" onClick={onShow}>Show v{arrived}</Button>
        </div>
      )}
    </>
  );
}

/**
 * "Show vN": brings the draft into view and moves focus there, so keyboard and screen-reader users land on what they
 * now review: the post's draft heading, or the reel page's preview (both focusable with tabIndex -1). Through
 * goToSection, so it scrolls without motion for people who asked for reduced motion.
 */
const showDraft = () => goToSection("draft-h", "reel-preview");

/**
 * A Pinterest Pin's planned board: a choice among the boards this view lists (only people who publish get them, so
 * others who edit the post see the plan without changing it), or the plan as text. Scheduling starts on it.
 */
function PlannedBoard({ data, canEdit, onSet }: { data: Release; canEdit: boolean; onSet: (board: { id: string; name: string } | null) => Promise<void> }) {
  const planned = data.plannedBoard ?? null;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Every listed account's boards, each once.
  const listed = Object.values(data.boards ?? {}).flatMap((l) => l ?? []).filter((b, n, all) => all.findIndex((x) => x.id === b.id) === n);
  if (!canEdit || !listed.length) {
    return planned ? <p className="text-sm"><span className="text-muted-foreground">Planned board</span> {planned.name}</p> : null;
  }
  async function pick(id: string) {
    setPending(true);
    setError(null);
    try {
      await onSet(id ? (listed.find((b) => b.id === id) ?? null) : null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="plan-board" className="text-sm font-medium">Planned board</label>
      <select id="plan-board" value={planned?.id ?? ""} disabled={pending} onChange={(e) => void pick(e.target.value)} aria-describedby="plan-board-help" className={SELECT_CLASS}>
        <option value="">No board planned</option>
        {/* A planned board no longer listed (deleted or renamed on Pinterest) still shows as the plan. */}
        {planned && !listed.some((b) => b.id === planned.id) && <option value={planned.id}>{planned.name}</option>}
        {listed.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      <p id="plan-board-help" className="text-xs text-muted-foreground">Scheduling starts on this board; it can still be changed then.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** Boards that couldn't be read, and reading them again. The button goes when they are there: focus moves to the board, or to the panel. */
function BoardsAgain({ onReload, children }: { onReload: () => Promise<void>; children: ReactNode }) {
  const [reading, setReading] = useState(false);
  const pressed = useRef(false);
  useEffect(() => () => {
    // Only when nothing else took the focus meanwhile.
    if (!pressed.current || document.activeElement !== document.body) return;
    const board = document.getElementById("pub-board");
    if (board) board.focus();
    else focusPanel();
  }, []);
  async function again() {
    // Not disabled while it reads: the button would lose the keyboard's focus.
    if (reading) return;
    pressed.current = true;
    setReading(true);
    await onReload();
    setReading(false);
  }
  return (
    <div className="flex flex-col items-start gap-2 text-sm">
      <p role="alert" className="text-destructive">{children}</p>
      <Button type="button" size="sm" variant="outline" className="pointer-coarse:min-h-11" aria-busy={reading} onClick={() => void again()}>{reading ? "Loading…" : "Load again"}</Button>
    </div>
  );
}

/** The way to Connections, for people who can connect an account; others read who can. */
export function ConnectionsLink({ can, children }: { can: boolean; children: ReactNode }) {
  return can
    ? <Link href={CONNECTIONS_PAGE} className="w-fit font-medium underline underline-offset-2">{children}</Link>
    : <span className="text-muted-foreground">{NEEDS_CONNECTOR}</span>;
}

/** approving: the press approves draft v`version` first (approveFirst). */
/** addPhotos: saves pictures added to a draft too short of them as a new draft (absent: this person can't edit the post). */
function PublishForm({ canConnect, waiting = false, shorten, base, data, photos = [], photoKeys, counted, addPhotos, version, packageHash, approving, onPublish, onReload, previewOwnsMedia = false }: { /** Holds integrations.manage. */ canConnect: boolean; /** Reads the post again, its boards included. */ onReload: () => Promise<void>; /** The AI label is being saved: nothing is booked until it is. */ waiting?: boolean; /** ShortenToPost, for a text too long for the account (absent: it fits, or this person can't edit the post). */ shorten?: ReactNode; /** The approved draft's picture keys, in order: what is sent (the previews only show them). */ photoKeys?: readonly string[]; /** The drawer's Preview shows and fixes the pictures; this form only points there. */ previewOwnsMedia?: boolean; base: string; data: Release; photos?: readonly { key: string; previewUrl: string }[]; counted: { all: number; usable: number }; addPhotos?: (added: string[]) => Promise<void>; version: number; /** The latest draft's; with `approving`, pinned with the version at mount. */ packageHash?: string | null; approving: boolean; onPublish: (b: Record<string, unknown>, pin: ApprovalPin) => Promise<void> }) {
  // Approve-first (the reel page): the draft this one press approves is the one shown when the form opened. A newer one
  // arriving meanwhile is announced, and Publish stays off until the person shows it. Plain publishing needs no pin:
  // the server publishes only the approved draft.
  const [pin, setPin] = useState<ApprovalPin>(() => ({ version, packageHash }));
  const arrived = approving ? arrivedSince(pin, { version, packageHash }) : null;
  const sent = approving ? pin : { version, packageHash };
  const { requirements: req, accounts } = data;
  const planned = data.plannedBoard?.id ?? null;
  // Booked before: the account it was booked on counts as the planned one, so a pin still follows its board. When
  // that account can't be used any more the person chooses, a pin's too. A copy keeps its own.
  const last = !data.copyFor && data.attempts[0]?.provider === req.provider && data.attempts[0].connectionId;
  const lastGone = plannedGone(accounts, last || null, req.provider);
  const own = lastGone ? last || null : plannedAccount(accounts, last || data.plannedConnectionId, planned, data.boards, data.copyFor);
  const start = own === "" ? "" : defaultAccount(accounts, own, data.copyFor, req.provider);
  const [picked, setPicked] = useState(start);
  // A board planned while the form is open brings its account with it, once, as boardChoice does for the board.
  const [boardSeen, setBoardSeen] = useState(planned);
  const [confirming, setConfirming] = useState(false);
  if (boardSeen !== planned) {
    setBoardSeen(planned);
    if (planned) {
      setPicked(start);
      setConfirming(false); // the confirm names the account: a change asks again
    }
  }
  // Confirm is for the version and the label the person saw when they armed it: another one asks again.
  const label = data.x?.madeWithAi?.value;
  const [armedFor, setArmedFor] = useState({ version, label });
  if (armedFor.version !== version || armedFor.label !== label) {
    setArmedFor({ version, label });
    setConfirming(false);
  }
  // An account connected while the form is open.
  if (!picked && start) setPicked(start);
  // One that went meanwhile is no choice any more: the person picks again, never another in its place.
  const account = accounts.find((a) => a.id === picked);
  const accountId = account?.id ?? "";
  // Boards made here, per account, merged into every reload so a poll that predates them doesn't drop them.
  const [made, setMade] = useState<Record<string, { id: string; name: string }[]>>({});
  const served = data.boards?.[accountId];
  const boards = useMemo(() => mergeBoards(served, made[accountId] ?? []), [served, made, accountId]);
  const [boardId, setBoardId] = useState("");
  // Only the approved draft's own pictures go out (the server refuses links and other files): its pictures, as signed
  // previews. Instagram takes JPEG only: a PNG picture on the draft isn't offered (the form says so below).
  // Every one, in order: a picture the channel can't take (a PNG on Instagram, one past its limit) isn't dropped
  // silently; Publish stays off and says why, and the picture comes off as a new draft.
  // Sent and counted from the draft's own keys (photoKeys): previews that failed to sign mustn't send a short list.
  // A reel posts none (approvedMedia): its picture is the calendar cover, never sent or counted.
  const keys = req.maxImages === 0 ? [] : photoKeys ?? photos.map((p) => p.key);
  const pngs = keys.length - usablePhotos(data.requirements.provider, keys.map((key) => ({ key }))).length;
  const uploads = req.maxImages === 0 ? [] : photos;
  // Pictures the draft lacks are added in AddPictures, saved as a new draft, never posted with this approval.
  const short = photoShortfall({ photoCount: counted.usable, minImages: req.minImages, maxImages: req.maxImages });
  const [photosAdded, setPhotosAdded] = useState(false);
  const imageCount = keys.length;
  const many = req.maxImages > 1;
  // A wall time in the brand's zone (DateTimeField), sent as the instant it names there.
  const times = useBrandTimes(base);
  const { zone, ready: zoneReady } = panelZone(data, times);
  // One date: the time starts on the planned date while it is still ahead, with Schedule chosen. Another time changes
  // the planned date (the server records it and tells the approver). Set once, when the brand's zone is first known
  // (at mount when it is cached, else when it arrives): before that the planned date can't be written as a wall time
  // in it, and the field is off. Adjusted during render (React's pattern for state that follows a prop), not in an
  // effect, so the form never paints "Now" first.
  const [prefill, setPrefill] = useState(() => nextPrefill(NO_PREFILL, zoneReady ? zone : null, data.scheduledFor));
  const [later, setLater] = useState(prefill.wall !== "");
  const [runAt, setRunAt] = useState(prefill.wall);
  if (!prefill.done && zoneReady) {
    const next = nextPrefill(prefill, zone, data.scheduledFor);
    setPrefill(next);
    if (next.wall) {
      setRunAt(next.wall);
      setLater(true);
    }
  }
  const runAtAt = later && runAt && zoneReady ? instantOf(runAt, zone) : null;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = PROVIDER_NAME[req.provider ?? ""] ?? "this channel";
  // A chosen time is lost on leaving (the prefilled planned date isn't a change).
  useUnsavedGuard(later && runAt !== prefill.wall);

  // Starts on the planned board when this account lists it, else the first; a plan set or changed while the form is open
  // moves the choice to it once (boardChoice).
  const plannedSeen = useRef<string | null>(null);
  useEffect(() => {
    const next = boardChoice(boards ?? [], boardId, planned, plannedSeen.current);
    if (next === null) return;
    if (next === planned) plannedSeen.current = planned;
    setBoardId(next);
  }, [boards, boardId, planned]);

  if (!req.provider) {
    return <p className="text-sm text-muted-foreground">This format is posted by hand: copy the approved text and download its pictures below, post it in the app, then say you posted it.</p>;
  }
  if (!accounts.length) {
    // The last try took the account out (Meta refused it for the app): say that, not "connect one". LinkedIn and X with no
    // account at all is posted by hand, so here it has one that stopped working.
    const reconnect = data.attempts[0]?.code === RECONNECT || namesAccount(req.provider);
    // These can't always be connected: Connections says whether it can, so the link doesn't promise it.
    return (
      <p className="text-sm">
        {reconnect ? `${approving ? "" : "Approved. "}The ${name} account needs reconnecting before this can publish.` : approving ? `Connect an account for ${name} to publish it.` : `Approved. Connect an account for ${name} to publish it.`}{" "}
        <ConnectionsLink can={canConnect}>{reconnect && !namesAccount(req.provider) ? "Reconnect" : "Open Connections"}</ConnectionsLink>
      </p>
    );
  }
  // The last try hit Pinterest's Trial access: another goes the same way until the app has Standard access. The form
  // stays usable (nothing here learns when that changes); it says why first.
  const trial = req.provider === "PINTEREST" && data.attempts[0]?.code === PINTEREST_TRIAL ? data.attempts[0].error : null;

  const held = copyNote(data.copyFor);
  // `own`: a pin keeps to its board, whose account can be another one than the post names.
  const gone = !held && plannedGone(accounts, own, req.provider);
  // A PNG on Instagram first (it comes off as a new draft), then the zone and a typed time that isn't one (or one
  // already past): publishBlocker would only say "Pick a date and time."
  const tooLong = !!data.x?.needsPremium;
  const missing = (tooLong ? X_NEEDS_PREMIUM : null) ?? (pngs > 0 ? `Instagram only takes JPEG: ${pngs === 1 ? "a picture on this draft is a PNG" : `${pngs} pictures on this draft are PNGs`}. Remove ${pngs === 1 ? "it" : "them"}${previewOwnsMedia ? " in Preview" : " by editing the post"}: that makes a new draft to approve.` : null)
    ?? (accountId ? null : gone ? accountGone(req.provider, lastGone) : "Choose the account to post from.")
    ?? (later && !zoneReady ? (times.failed ? "Couldn't read the business's time zone. Reload to schedule, or publish now." : "Reading the business's time zone…") : later && runAt ? rowDateProblem(runAt, zone, "move") : null) ?? publishBlocker({
    needsBoard: req.needsBoard, boards, boardId, uploading: false, imageCount, minImages: req.minImages, maxImages: req.maxImages,
    allHttps: true, noVideo: req.needsVideo && !req.studio && data.hasVideo === false, later, runAt: runAtAt ? runAtAt.toISOString() : "", now: new Date(), photosAdded, shortBy: short,
  });

  // Its account wasn't found by the planned board: perhaps because these couldn't be read.
  const unread = req.needsBoard && !accountId ? accounts.filter((a) => data.boards?.[a.id] === null) : [];

  async function go() {
    if (!confirming) return setConfirming(true);
    setPending(true);
    setError(null);
    try {
      await onPublish({
        connectionId: accountId,
        ...(req.needsBoard ? { boardId, boardName: boards?.find((b) => b.id === boardId)?.name } : {}),
        ...(keys.length ? { mediaKeys: keys } : {}),
        ...(later && runAtAt ? { runAt: runAtAt.toISOString() } : {}),
        ...shownLabel(data),
      }, sent);
      setConfirming(false);
    } catch (e) {
      setError(errorMessage(e));
      setConfirming(false);
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void go(); }} onChange={() => setConfirming(false)}>
      {approving && <ArrivedBanner arrived={arrived} pinned={pin.version} onShow={() => { setPin({ version, packageHash }); setError(null); showDraft(); }} />}
      {arrived === null && <p className="text-sm text-muted-foreground">{approving ? `Publishing approves draft v${pin.version} first.` : `Draft v${version} is approved. Choose where and when it goes out.`}</p>}
      {held && <p className="text-sm text-muted-foreground">{held} Other accounts may have their own copy of it: check before you post it on one of them.</p>}
      {accounts.length > 1 || held || gone || !accountId ? (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">{name} account</legend>
          {accounts.map((a) => (
            <label key={a.id} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="radio" name="account" value={a.id} checked={accountId === a.id} onChange={() => setPicked(a.id)} className="size-4 accent-primary" />
              {a.displayName}
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="text-sm">Posting as <span className="font-medium">{accounts[0].displayName}</span> on {name}</p>
      )}

      {unread.length > 0 && <BoardsAgain onReload={onReload}>Couldn&rsquo;t load the boards of {unread.map((a) => a.displayName).join(", ")}.</BoardsAgain>}
      {req.needsBoard && accountId && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="pub-board" className="text-sm font-medium">Board</label>
          {boards === undefined ? (
            <ListSkeleton label="Loading boards" rows={2} />
          ) : boards === null ? (
            <BoardsAgain onReload={onReload}>Couldn&rsquo;t load boards from Pinterest. If it keeps failing, reconnect the account.</BoardsAgain>
          ) : boards.length === 0 ? (
            <p className="text-sm text-muted-foreground">This account has no boards yet. Create one below.</p>
          ) : (
            <select id="pub-board" value={boardId} onChange={(e) => setBoardId(e.target.value)} className={SELECT_CLASS}>
              {!boardId && <option value="">Choose a board</option>}
              {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          {boards !== undefined && (
            <NewBoard
              key={accountId}
              url={`${base}/connections/${encodeURIComponent(accountId)}/pinterest/boards`}
              onMade={(b) => {
                setMade((m) => ({ ...m, [accountId]: [...(m[accountId] ?? []), b] }));
                setBoardId(b.id);
              }}
            />
          )}
        </div>
      )}

      {req.needsVideo && !req.studio && data.hasVideo !== false && (
        <p className="text-xs text-muted-foreground">{req.provider === "META" ? "The video is the one on the approved draft." : "Instagram gets the video on the approved draft."} To use another video, choose it above: that makes a new draft to approve.</p>
      )}
      {req.provider === "YOUTUBE" && (
        <p className="text-xs text-muted-foreground">YouTube gets the approved video with its title, description, tags and privacy. Large clips take a few minutes to upload.</p>
      )}
      {req.maxImages > 0 && (
      <div className="flex flex-col gap-1.5">
        {/* The approved draft's pictures only: no links to paste or other files to upload. */}
        <p className="text-sm font-medium">{many ? `Images (${req.minImages ? `${req.minImages} to` : "up to"} ${req.maxImages})` : "Image"} {!req.needsImage && <span className="font-normal text-muted-foreground">(optional)</span>}</p>
        {uploads.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Images to post">
            {uploads.map((u, i) => (
              <li key={u.key} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed link */}
                <img src={u.previewUrl} alt={`Image ${i + 1}`} className="size-16 rounded-md border border-border object-cover" />
              </li>
            ))}
          </ul>
        )}
        {short > 0 && previewOwnsMedia ? (
          <p className="text-xs text-muted-foreground">Fix the pictures in Preview: adding them makes a new draft to approve.</p>
        ) : short > 0 ? (
          <AddPictures base={base} checkOptional={data.checkOptional} requirements={req} counted={counted} version={version} addPhotos={addPhotos} onPending={setPhotosAdded} />
        ) : (
          <p className="text-xs text-muted-foreground">This post publishes the pictures on its approved draft. To use another picture, edit the post first.</p>
        )}
      </div>
      )}

      <fieldset className="flex flex-col gap-2">
        <SegmentedRadios label="When" name="publish-when" value={later ? "later" : "now"} onChange={(v) => { setLater(v === "later"); setConfirming(false); }} options={[{ value: "now", label: "Now" }, { value: "later", label: "Schedule" }]} />
        {later && (
          <DateTimeField
            id="publish-at"
            label="Publish date and time"
            value={runAt}
            onChange={(wall) => { setRunAt(wall); setConfirming(false); }}
            zone={zone}
            viewer={times.viewer}
            disabled={!zoneReady}
            min={wallIn(new Date(), zone)}
            warnings={runAtAt && !sameMinute(data.scheduledFor, runAtAt) ? [DATE_CHANGE_HINT] : []}
          />
        )}
      </fieldset>

      {data.x && <XNotes x={data.x} at={runAtAt} refused={data.attempts[0]?.code === X_MONTH_LIMIT ? data.attempts[0].error : null} />}
      {error && <p role="alert" className="flex items-start gap-2 text-sm text-destructive"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{error}</p>}
      {trial && <p className="flex items-start gap-2 text-sm"><Info aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />The last try didn&rsquo;t go out: {trial}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending || waiting || Boolean(missing) || arrived !== null} aria-describedby={arrived !== null ? "arrived" : missing ? "publish-why" : undefined}>
          {later ? <CalendarClock aria-hidden /> : <Send aria-hidden />}
          {pending ? (later ? "Scheduling…" : "Publishing…") : confirming && account ? (later ? `Confirm: schedule for ${account.displayName}` : `Confirm: post to ${account.displayName} now`) : later ? "Schedule" : "Publish now"}
        </Button>
        {confirming && account && !pending && <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>}
      </div>
      {missing && <p id="publish-why" className="flex items-start gap-2 text-sm text-muted-foreground"><Info aria-hidden className="mt-0.5 size-4 shrink-0" />{missing}</p>}
      {tooLong && (
        <p className="text-sm">
          {X_PREMIUM_RECONNECT} <ConnectionsLink can={canConnect}>Open Connections</ConnectionsLink>
        </p>
      )}
      {shorten}
    </form>
  );
}

/**
 * A non-Studio reel's video: a clip uploaded and checked on the video upload path (uploadClip), then saved on the draft
 * at once (onChosen: a new version, back through Quality and approval). Only a verified clip of this brand can be
 * named; there is no link to paste.
 */
function ReelVideo({ base, limits, checkOptional, version, hasVideo, carried, editing, onChosen }: { base: string; /** What the video must be. */ limits: string; checkOptional?: boolean; version: number; hasVideo: boolean; carried: boolean; /** Which editor is open, if any: choosing a video waits for it. */ editing: "draft" | "alt" | null; onChosen: (key: string) => Promise<void> }) {
  const [rights, setRights] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // An upload or a save under way is lost on leaving.
  useUnsavedGuard(step !== null);

  async function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    setStep("Uploading…");
    try {
      const up = await uploadClip(base, file, rights, setStep, "reel");
      if (!up.key) throw new ApiError(0, "The server didn't name the checked video. Reload and try again.");
      setStep("Saving…");
      await onChosen(up.key);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setStep(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <p className="text-sm font-medium">{carried ? "Or choose a new video" : hasVideo ? "Change the video" : "Choose the reel’s video"}</p>
      <p className="text-xs text-muted-foreground">{limits}. Saving it makes draft v{version + 1}: {afterSave(checkOptional)} before it can publish.</p>
      <label className="flex min-h-11 items-start gap-2 text-sm">
        <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} disabled={step !== null} className="mt-0.5 size-4 accent-primary" />
        <span>I have the rights to post this video, its music and anyone in it.</span>
      </label>
      <input ref={fileInput} type="file" accept="video/mp4,video/quicktime" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void choose(e.target.files?.[0])} />
      <Button type="button" variant="outline" className="w-fit" disabled={!rights || step !== null || editing !== null} aria-describedby={editing ? "reel-video-editing" : undefined} onClick={() => fileInput.current?.click()}>
        {step ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : <Upload aria-hidden />} {carried ? "Choose a new video" : hasVideo ? "Choose another video" : "Choose a video"}
      </Button>
      {/* Read out as it moves on: uploading, checking, saving. */}
      <p role="status" aria-live="polite" className="text-xs text-muted-foreground empty:hidden">{step ?? ""}</p>
      {editing && <p id="reel-video-editing" className="text-xs text-muted-foreground">{editing === "alt" ? "Save or cancel your alt text first" : "Save or cancel your edit to the draft first"}: choosing a video saves a new draft.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** Uploads files to the brand's private storage one by one, handing each stored picture on as it lands. */
async function uploadMedia(base: string, files: readonly File[], onOne: (u: { key: string; previewUrl: string }) => void, provider: string | null | undefined, onStep: (text: string, percent: number | null) => void) {
  if (nonJpeg(provider, files)) throw new Error("Instagram only accepts JPEG photos. Choose .jpg files.");
  for (const [i, file] of files.entries()) {
    const text = files.length > 1 ? `Uploading ${i + 1} of ${files.length}…` : "Uploading…";
    onStep(text, null);
    const body = new FormData();
    body.append("file", file);
    onOne(await request<{ key: string; previewUrl: string }>(`${base}/media`, { method: "POST", body, headers: {}, onUpload: (p) => (p < 100 ? onStep(text, p) : onStep("Processing…", null)) }));
  }
}

/**
 * The pictures a draft that fixes its pictures lacks (photoShortfall). They're saved as a new draft (addPhotos: the
 * same edit a person's save sends), which goes through Quality and needs approval again; never posted with this
 * approval. addPhotos absent: this person can't edit the post. onPending: added pictures wait to be saved.
 */
export function AddPictures({ base, checkOptional, requirements: req, counted, version, addPhotos, onPending, approved = true, intro }: { /** The draft is the approved one (the wording says "the approved draft"); otherwise "this draft". */ approved?: boolean; /** The opening line when the draft isn't short (the drawer adds pictures up to the channel's most). */ intro?: string; base: string; /** A person wrote the draft (afterSave). */ checkOptional?: boolean; requirements: Release["requirements"]; counted: { all: number; usable: number }; version: number; addPhotos?: (added: string[]) => Promise<void>; onPending?: (pending: boolean) => void }) {
  const many = req.maxImages > 1;
  const [added, setAdded] = useState<{ key: string; previewUrl: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [step, setStep] = useState<{ text: string; percent: number | null }>({ text: "", percent: null });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const pending = uploading || added.length > 0;
  useUnsavedGuard(pending);
  useEffect(() => onPending?.(pending), [pending, onPending]);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    setError(null);
    try {
      // Only as many as the channel takes with the draft's own usable pictures (the others come off: addPhotosEdit); the
      // rest isn't uploaded.
      const room = Math.max(0, req.maxImages - counted.usable - added.length);
      const picked = Array.from(files);
      const taken = picked.slice(0, room);
      await uploadMedia(base, taken, (u) => setAdded((prev) => [...prev, u]), req.provider, (text, percent) => setStep({ text, percent }));
      setStep({ text: taken.length ? `Uploaded ${pictureCount(taken.length)}.` : "", percent: null });
      if (picked.length > room) setError(`This channel takes at most ${req.maxImages} pictures; only ${room} more fit.`);
    } catch (e) {
      setStep({ text: "", percent: null });
      setError(errorMessage(e));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  async function save() {
    if (!addPhotos) return;
    const tooMany = addedTooMany(req.maxImages, counted.usable, added.length);
    if (tooMany) return setError(tooMany);
    setSaving(true);
    setError(null);
    try {
      await addPhotos(added.map((u) => u.key));
      // Saved: nothing waits any more, so leaving the page doesn't ask.
      setAdded([]);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <p className="text-sm">{intro ?? (req.minImages > 1 ? `This carousel needs at least ${req.minImages} pictures; ${approved ? "the approved draft" : "this draft"} has ${counted.usable} usable.` : `This post needs a picture; ${approved ? "the approved draft" : "this draft"} has none.`)}</p>
      {addPhotos ? (
        <>
          <p className="text-xs text-muted-foreground">Add {req.provider === "INSTAGRAM" ? "JPG" : "JPG or PNG"} pictures (up to 4 MB each). Saving them makes draft v{version + 1}: {afterSave(checkOptional)} before it can publish.{counted.all > counted.usable ? " The draft's pictures this channel can't post come off it." : ""}</p>
          {added.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Pictures to add">
              {added.map((u, i) => (
                <li key={u.key} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed link */}
                  <img src={u.previewUrl} alt={`Added picture ${i + 1}`} className="size-16 rounded-md border border-border object-cover" />
                  <button type="button" onClick={() => setAdded((prev) => prev.filter((x) => x.key !== u.key))} aria-label={`Remove added picture ${i + 1}`} className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full border border-border bg-background text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <X aria-hidden className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <input ref={fileInput} type="file" accept={req.provider === "INSTAGRAM" ? "image/jpeg" : "image/jpeg,image/png"} multiple={many} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void upload(e.target.files)} />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" disabled={uploading || saving || counted.usable + added.length >= req.maxImages} onClick={() => fileInput.current?.click()}>
              <ImageUp aria-hidden /> {uploading ? <UploadText text={step.text} percent={step.percent} /> : "Add pictures"}
            </Button>
            {/* The button's own words aren't read out as they change. */}
            <span role="status" className="sr-only">{step.text.replace(/…$/, "")}</span>
            {added.length > 0 && (
              <Button type="button" disabled={uploading || saving} onClick={() => void save()}>
                {saving ? "Saving…" : `Save as draft v${version + 1}`}
              </Button>
            )}
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </>
      ) : (
        <p className="text-xs text-muted-foreground">Someone who can edit the post can add pictures. That makes a new draft, which needs approval again.</p>
      )}
    </div>
  );
}

/**
 * "New board" under Board: a name and a Secret box, made on Pinterest at once. Enter in the name creates the board
 * (it never submits the publish form around it); focus goes to the name on open and back to the toggle on close.
 */
function NewBoard({ url, onMade }: { url: string; onMade: (b: { id: string; name: string }) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [secret, setSecret] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) field.current?.focus();
    else if (wasOpen.current) toggle.current?.focus();
    wasOpen.current = open;
  }, [open]);

  function close() {
    setOpen(false);
    setName("");
    setSecret(false);
    setError(null);
  }
  async function create() {
    if (pending || !name.trim()) return;
    setPending(true);
    setError(null);
    try {
      onMade(await request<{ id: string; name: string }>(url, { method: "POST", body: JSON.stringify({ name: name.trim(), privacy: secret ? "SECRET" : "PUBLIC" }) }));
      close();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }

  if (!open) {
    return (
      <Button ref={toggle} type="button" variant="ghost" size="sm" className="w-fit" onClick={() => setOpen(true)}>
        <Plus aria-hidden /> New board
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border p-3">
      <label htmlFor="new-board-name" className="text-sm font-medium">New board name</label>
      <Input
        id="new-board-name"
        ref={field}
        value={name}
        maxLength={50}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void create(); } }}
        className="h-11"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? "new-board-error" : undefined}
      />
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} className="size-4 accent-primary" />
        Secret board (only you and people you invite see it)
      </label>
      {error && <p id="new-board-error" role="alert" className="flex items-start gap-2 text-sm text-destructive"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={pending || !name.trim()} onClick={() => void create()}>{pending ? "Creating…" : "Create board"}</Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={close}>Cancel</Button>
      </div>
    </div>
  );
}

/**
 * An approved story posted by a person: when it is due (Today shows it from then on), the frames as one zip, then
 * "I posted it" with the story's link if they have it.
 */
const downloadStoryFrames = (base: string, id: string) => downloadFile(`${base}/stories/${encodeURIComponent(id)}/package?format=zip`, `story-${id}.zip`);

/** An approved story's frames as a zip, for someone who can download but not publish (content.download, e.g. a client reviewer). */
function DownloadFrames({ base, id }: { base: string; id: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run() {
    setPending(true);
    setError(null);
    try {
      await downloadStoryFrames(base, id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="flex flex-col gap-1.5">
      <Button variant="outline" className="w-fit" disabled={pending} onClick={() => void run()}>
        <Download aria-hidden /> {pending ? "Preparing…" : "Download frames"}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

function StoryByHand({ heading = "Or post it by hand", channel, base, id, data, canDownload, onAct }: { heading?: string; channel?: string; base: string; id: string; data: Release; canDownload: boolean; onAct: (body: Record<string, unknown>) => Promise<void> }) {
  // A wall time in the brand's zone (DateTimeField); empty is now.
  const [at, setAt] = useState("");
  const times = useBrandTimes(base);
  const { zone, ready: zoneReady } = panelZone(data, times);
  const atAt = at && zoneReady ? instantOf(at, zone) : null;
  const atProblem = !at ? null : !zoneReady ? "Reading the business's time zone…" : atAt ? null : wallProblem(at, zone);
  const [link, setLink] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const due = data.byHand && data.scheduledFor ? data.scheduledFor : null;

  async function run(key: string, fn: () => Promise<unknown>) {
    setPending(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(null);
    }
  }
  const download = () => downloadStoryFrames(base, id);

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <h3 className="text-sm font-medium">{heading}</h3>
      {due && <p className="text-sm">Post by hand · {times.fmt(due)}</p>}
      <div className="flex flex-wrap items-end gap-2">
        <DateTimeField id="byhand-at" label={`${due ? "Change the time" : "Post by hand at"} (empty: now)`} value={at} min={wallIn(new Date(), zone)} onChange={setAt} zone={zone} viewer={times.viewer} />
        <Button variant="outline" disabled={pending !== null || !!atProblem} onClick={() => run("at", () => onAct({ action: "byHand", at: (atAt ?? new Date()).toISOString() }).then(() => setAt("")))}>
          <CalendarClock aria-hidden /> {pending === "at" ? "Saving…" : due ? "Change time" : "Post by hand"}
        </Button>
        {due && (
          <Button variant="ghost" disabled={pending !== null} onClick={() => run("off", () => onAct({ action: "byHand", at: null }))}>
            {pending === "off" ? "Saving…" : "Stop posting by hand"}
          </Button>
        )}
      </div>
      {atProblem && <p className="text-xs text-destructive">{atProblem}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {canDownload && (
          <Button variant="outline" disabled={pending !== null} onClick={() => run("zip", download)}>
            <Download aria-hidden /> {pending === "zip" ? "Preparing…" : "Download frames"}
          </Button>
        )}
        {/* The server takes no link to a Facebook story yet (story.linkNotYet). */}
        {channel !== "FACEBOOK_STORY" && <Input type="url" inputMode="url" aria-label="Story link (optional)" placeholder="Story link (optional)" value={link} onChange={(e) => setLink(e.target.value)} className="h-9 w-64 max-w-full" />}
        <Button disabled={pending !== null} onClick={() => run("posted", () => onAct({ action: "postedByHand", ...(link.trim() ? { url: link.trim() } : {}) }))}>
          <Check aria-hidden /> {pending === "posted" ? "Saving…" : "I posted it"}
        </Button>
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        {byHandSteps(channel).map((s) => <li key={s}>{s}</li>)}
      </ol>
      {error && <p role="alert" className="flex items-start gap-2 text-sm text-destructive"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{error}</p>}
    </div>
  );
}

/** An approved post someone put up themselves: says so, with the post's link if they have it. The server checks the link and shows its refusal as sent. */
/** `studio`: a studio reel needs its link (its results are followed from it), as on the phone. */
function PostedByHand({ studio, onAct }: { studio: boolean; onAct: (body: Record<string, unknown>) => Promise<void> }) {
  const [link, setLink] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setPending(true);
    setError(null);
    try {
      await onAct({ action: "postedByHand", ...(link.trim() ? { url: link.trim() } : {}) });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-4">
      <h3 className="text-sm font-medium">Posted it yourself?</h3>
      <div className="flex flex-wrap items-center gap-2">
        <Input type="url" inputMode="url" aria-label={studio ? "Post link" : "Post link (optional)"} placeholder={studio ? "Post link (required)" : "Post link (optional)"} required={studio} value={link} onChange={(e) => setLink(e.target.value)} className="h-9 w-64 max-w-full" />
        <Button variant="outline" disabled={pending || (studio && !link.trim())} onClick={save}>
          <Check aria-hidden /> {pending ? "Saving…" : "I posted it"}
        </Button>
      </div>
      {error && <p role="alert" className="flex items-start gap-2 text-sm text-destructive"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{error}</p>}
    </div>
  );
}

const ATTEMPT: Record<Attempt["status"], string> = {
  SCHEDULED: "Scheduled",
  PUBLISHING: "Publishing…",
  PUBLISHED: "Published",
  FAILED: "Not posted",
  PENDING_VERIFY: "Check needed",
  PARTIAL: "Partly posted",
  CANCELLED: "Cancelled",
};
const VERDICT: Record<Decision["verdict"], string> = { APPROVED: "approved", CHANGES_REQUESTED: "asked for changes to", REJECTED: "rejected" };

function History({ canConnect, url, fmt, data, removals, canPublish, onSettle, onAct, onMakeMain }: { /** Holds integrations.manage. */ canConnect: boolean; url: string; /** A time in the brand's zone and the viewer's (useBrandTimes). */ fmt: (iso: string) => string; removals: PhotoRemoval[]; data: Release; canPublish: boolean; onSettle: (attemptId: string, action: "cancel" | "posted" | "not-posted", link?: string) => Promise<void>; onAct: (body: Record<string, unknown>) => Promise<void>; /** Absent when this person can't change the main version now. */ onMakeMain?: (latest: number, from: number) => Promise<MadeMain | undefined> }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [link, setLink] = useState("");
  // A partly posted story whose posted frames expired: the server said so; the next "Post the rest" confirms.
  const [expiredOk, setExpiredOk] = useState<string | null>(null);
  const [doneAsk, setDoneAsk] = useState<string | null>(null);
  const mains = data.mainVersions ?? [];
  const latest = data.latestVersion;
  const rows = [
    ...data.decisions.map((d) => ({ at: d.at, key: d.id, d, a: null as Attempt | null })),
    ...data.attempts.map((a) => ({ at: a.publishedAt ?? a.runAt, key: a.id, d: null as Decision | null, a })),
    ...removals.map((r) => ({ at: r.at, key: `removed:${r.at}`, d: null as Decision | null, a: null as Attempt | null, r })),
    ...mains.map((m) => ({ at: m.at, key: `main:${m.version}`, d: null as Decision | null, a: null as Attempt | null, m })),
    ...(data.typeChanges ?? []).map((t) => ({ at: t.at, key: `type:${t.version}`, d: null as Decision | null, a: null as Attempt | null, t })),
  ].sort((x, y) => +new Date(y.at) - +new Date(x.at));
  // An older server has no main versions: nothing to list or choose then.
  const listable = latest !== null && latest > 1 && !!data.mainVersions;
  // Every version, also those nobody decided on: the post view names none, so the preview's are read once asked for,
  // and again when a newer one arrives. Until then the list offers nothing.
  const [showAll, setShowAll] = useState(false);
  const [all, setAll] = useState<PreviewResponse["versions"] | "failed" | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!showAll) return;
    let live = true;
    request<Pick<PreviewResponse, "versions">>(`${url}/preview`).then((r) => live && setAll(r.versions), () => live && setAll("failed"));
    return () => {
      live = false;
    };
  }, [showAll, url, latest, tries]);
  if (!rows.length && !listable) return null;
  // The main version is always the latest. The one it was copied from is it already, so that has no button; every other
  // older version named here has one, on its newest row.
  const copyOf = mains.find((m) => m.version === latest)?.from ?? null;
  const offered = new Map<number, string>();
  // The open list offers each version itself.
  if (onMakeMain && latest !== null && !showAll)
    for (const row of rows) {
      const v = row.d ? row.d.version : "m" in row ? row.m.replaced : null;
      if (v !== null && v < latest && v !== copyOf && !offered.has(v)) offered.set(v, row.key);
    }
  const makeMain = (v: number | null, key: string, label?: string) =>
    onMakeMain && latest !== null && v !== null && offered.get(v) === key ? <span><MakeMain from={v} latest={latest} label={label} focusId="history-h" onMake={(shown) => onMakeMain(shown, v)} /></span> : null;

  async function settle(id: string, action: "cancel" | "posted" | "not-posted") {
    if (action === "posted" && link.trim() && !safeHttpUrl(link.trim())) return setError("That post link isn't a web address.");
    setPending(id + action);
    setError(null);
    try {
      await onSettle(id, action, action === "posted" ? link.trim() : undefined);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(null);
    }
  }

  // A story's own actions: post the rest, mark as done, say whether a frame appeared.
  async function story(key: string, body: Record<string, unknown>) {
    setPending(key);
    setError(null);
    try {
      await onAct(body);
      setExpiredOk(null);
    } catch (e) {
      if (e instanceof ApiError && e.code === "story.expiredConfirm") setExpiredOk(String(body.attemptId));
      setError(errorMessage(e));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="border-t border-border pt-4">
      <h3 id="history-h" tabIndex={-1} className="text-xs font-semibold text-muted-foreground focus-visible:outline-none">History</h3>
      {listable && (
        <div className="mt-2 flex flex-col items-start gap-2">
          <p className="text-sm">Main version: <span className="font-medium">v{latest}</span>{copyOf !== null && `, taken from v${copyOf}`}</p>
          <Button size="sm" variant="ghost" className="-ml-3" aria-expanded={showAll} onClick={() => setShowAll((s) => !s)}>{showAll ? "Hide versions" : "Show all versions"}</Button>
          {showAll && (
            <div className="w-full">
              {all === "failed" ? (
                <LoadFailed what="the versions" onRetry={() => { setAll(null); setTries((n) => n + 1); }} />
              ) : all === null ? (
                <ListSkeleton label="Loading the versions" rows={2} />
              ) : (
                <VersionList versions={all} focusId="history-h" onMake={onMakeMain && all[0]?.version === latest ? onMakeMain : undefined} />
              )}
            </div>
          )}
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      <ol className="mt-2 flex flex-col divide-y divide-border">
        {rows.map((row) => {
          const { key, d, a } = row;
          const r = "r" in row ? row.r : undefined;
          if (r) {
            return (
              <li key={key} className="py-2.5 text-sm">
                {removalText(r)}
                <span className="text-muted-foreground"> · {fmt(r.at)}</span>
              </li>
            );
          }
          if ("t" in row) {
            return (
              <li key={key} className="py-2.5 text-sm">
                {typeChangeText(row.t)}
                <span className="text-muted-foreground"> · {fmt(row.t.at)}</span>
              </li>
            );
          }
          if ("m" in row) {
            return (
              <li key={key} className="flex flex-col gap-1.5 py-2.5 text-sm">
                <span>
                  {mainVersionText(row.m)}
                  <span className="text-muted-foreground"> · {fmt(row.m.at)}</span>
                </span>
                {makeMain(row.m.replaced, key, `Make v${row.m.replaced} the main version`)}
              </li>
            );
          }
          const mark = d && approvalMark(d, data);
          const overdue = a?.status === "SCHEDULED" && new Date(a.runAt).getTime() < Date.now();
          return d ? (
            <li key={key} className="flex flex-col gap-0.5 py-2.5 text-sm">
              <span>
                <span className="font-medium">{d.by}</span> {VERDICT[d.verdict]} {d.version ? `v${d.version}` : "an earlier draft"}
                {d.override && ` anyway: ${d.override.join(", ")}`}
                {d.carriedFrom != null && `, kept from v${d.carriedFrom}`}
                <span className="text-muted-foreground"> · {fmt(d.at)}</span>
                {d.byClient && <span className="ml-2 rounded-badge bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{d.verdict === "APPROVED" ? "Approved by client" : "Client"}</span>}
                {mark && <span className="ml-2 rounded-badge bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{mark}</span>}
              </span>
              {d.note && <span className="text-muted-foreground">&ldquo;{d.note}&rdquo;</span>}
              {makeMain(d.version, key)}
            </li>
          ) : a ? (
            <li key={key} className="flex flex-col gap-1.5 py-2.5 text-sm">
              <span className="flex flex-wrap items-center gap-2">
                <StatusBadge status={a.status}>{overdue ? "Overdue" : ATTEMPT[a.status]}</StatusBadge>
                <span>
                  {PROVIDER_NAME[a.provider] ?? a.provider} · {a.account}
                  <span className="text-muted-foreground"> · {fmt(a.status === "PUBLISHED" && a.publishedAt ? a.publishedAt : a.runAt)}{a.version ? ` · v${a.version}` : ""} · by {a.by}</span>
                </span>
                {a.status === "PUBLISHED" && safeHttpUrl(a.externalUrl) && (
                  <a href={safeHttpUrl(a.externalUrl)!.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline">
                    View post <ExternalLink aria-hidden className="size-3" />
                  </a>
                )}
              </span>
              {a.frames !== undefined && a.progress && (
                <span className="text-muted-foreground">{a.progress.filter((f) => f.state === "published").length} of {a.frames} frames posted</span>
              )}
              {a.error && a.status !== "PUBLISHED" && <span className="text-muted-foreground">{a.error}</span>}
              {/* The latest try only: an older one's account may have been reconnected since. */}
              {a.code === RECONNECT && a.id === data.attempts[0]?.id && (
                <ConnectionsLink can={canConnect}>{namesAccount(a.provider) ? "Open Connections" : "Reconnect"}</ConnectionsLink>
              )}
              {overdue && <span className="text-muted-foreground">Overdue: waiting for the job runner to post it.</span>}
              {!canPublish && a.status === "PENDING_VERIFY" && <span className="text-muted-foreground">Waiting for someone who can publish to confirm whether it posted.</span>}
              {/* On a Facebook story in the words of the server's own text, which sends people to this button. */}
              {canPublish && a.status === "SCHEDULED" && (
                <span>
                  <Button size="sm" variant="outline" disabled={pending !== null} onClick={() => settle(a.id, "cancel")}>
                    {pending === a.id + "cancel" ? "Cancelling…" : a.provider === "META" && a.frames !== undefined ? "Cancel the schedule" : "Cancel"}
                  </Button>
                </span>
              )}
              {canPublish && a.frames !== undefined && a.status === "PARTIAL" && (
                <span className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" disabled={pending !== null} onClick={() => story(a.id + "rest", { action: "postRest", attemptId: a.id, ...(expiredOk === a.id ? { confirm: true } : {}) })}>
                    {pending === a.id + "rest" ? "Posting…" : expiredOk === a.id ? "Post the rest anyway" : "Post the rest"}
                  </Button>
                  {/* Two steps: marking done closes off "Post the rest" for good. */}
                  <Button size="sm" variant="ghost" disabled={pending !== null} onClick={() => (doneAsk === a.id ? story(a.id + "done", { action: "markDone", attemptId: a.id }) : setDoneAsk(a.id))}>
                    {pending === a.id + "done" ? "Saving…" : doneAsk === a.id ? "Yes, leave the rest unposted" : "Mark as done"}
                  </Button>
                </span>
              )}
              {canPublish && a.frames !== undefined && a.status === "PENDING_VERIFY" && a.progress?.filter((f) => f.state === "publishing").map((f) => (
                <span key={f.i} className="flex flex-wrap items-center gap-2">
                  Did frame {f.i + 1} appear?
                  <Button size="sm" variant="outline" disabled={pending !== null} onClick={() => story(a.id + "yes", { action: "settleFrame", attemptId: a.id, frame: f.i, appeared: true })}>Yes</Button>
                  <Button size="sm" variant="outline" disabled={pending !== null} onClick={() => story(a.id + "no", { action: "settleFrame", attemptId: a.id, frame: f.i, appeared: false })}>No</Button>
                </span>
              ))}
              {canPublish && a.frames === undefined && a.status === "PENDING_VERIFY" && (
                <span className="flex flex-wrap items-center gap-2">
                  <Input type="url" inputMode="url" aria-label="Post link (optional)" placeholder="Post link (optional)" value={link} onChange={(e) => setLink(e.target.value)} className="h-9 w-64 max-w-full" />
                  <Button size="sm" variant="outline" disabled={pending !== null} onClick={() => settle(a.id, "posted")}>It&rsquo;s live</Button>
                  <Button size="sm" variant="outline" disabled={pending !== null} onClick={() => settle(a.id, "not-posted")}>It didn&rsquo;t post</Button>
                </span>
              )}
            </li>
          ) : null;
        })}
      </ol>
    </div>
  );
}
