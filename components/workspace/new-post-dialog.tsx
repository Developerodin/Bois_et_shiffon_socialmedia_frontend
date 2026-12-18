"use client";

import { useEffect, useState } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { LibraryPicker } from "@/components/library/library-picker";
import { ApiError, errorMessage, request } from "@/components/settings/api";
import { selectClass } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { channelsFor, composeChoices, INSTAGRAM_AND_FACEBOOK } from "@/lib/new-post";
import { postedByHand, type ChannelSummary } from "@/lib/social-channels";
import { toast } from "@/components/ui/toast";
import { MediaManager, picturesProblem } from "@/components/workspace/post-editor/media-manager";
import { emptyReelDraft, ReelPostFields, reelBody, reelDraftProblem, type ReelDraft } from "@/components/workspace/reel-post-fields";
import { emptyYouTubeDraft, YouTubePostFields, youtubeBody, youtubeDraftProblem, type YouTubeDraft } from "@/components/workspace/youtube-post-fields";
import { workspaceIdOf } from "@/lib/plan-credits";
import { instantOf, wallIn } from "@/lib/zoned-time";
import { useBrandZone } from "@/components/shell/brand-zone";
import { DateTimeField, wallProblem } from "@/components/workspace/post-date-field";
import { cn } from "@/lib/utils";
import { CAPTION_LIMITS, CHANNEL_SPEC, CONTENT_GOALS, CONTENT_GOAL_LABELS, counterMaxFor, postedLength, premiumNote, writtenPostProblem, type ContentGoal, type LibraryPhoto, type SpecChannel } from "@/shared";

const DIRECTION_MAX = 2000;

/** A wall time in `from` as the same instant's wall time in `to` (unchanged when it isn't one). */
const rezone = (wall: string, from: string, to: string) => {
  const at = wall ? instantOf(wall, from) : null;
  return at ? wallIn(at, to) : wall;
};

/**
 * "New post" for people who can create content. Instagram posts and carousels: a product photo, a goal and a note,
 * then the Creator drafts it. Facebook, Pinterest, Threads, LinkedIn and X: the person writes it (within the channel's
 * limits, shared with the server) and it goes to the check. YouTube: the person picks a video (a Studio reel or an uploaded
 * clip) and writes its title and description; it goes to the check too. Instagram and Facebook: the person writes one text,
 * which becomes a post on each, approved and edited apart. An Instagram Reel: a video they upload and its
 * caption, straight to approval. A story points to where those are made.
 * With `open`/`onOpenChange` (the top bar's quick create) the caller opens it and no "New post" button shows.
 * The optional date and time field always shows, in the brand's zone (UTC when the brand has none), with the viewer's
 * own time under it when different, as the post panel's Date and time row: `at` (a datetime-local
 * value; the calendar's empty day) fills it; empty, the post is made undated (No date).
 * `filter`: the calendar's channel filter (a channel or a group); the dialog offers that channel's choices and starts on
 * the first. Without it, every channel. `reelsOn`: the Reels pages are on, so a Reel links to them too.
 */
export function NewPostDialog({ base, canCreate, onCreated, open: openProp, onOpenChange, at, atZone, filter, labelClassName, reelsOn = false }: { base: string; canCreate: boolean; onCreated: (id: string) => void; open?: boolean; onOpenChange?: (o: boolean) => void; at?: string; /** The zone `at` is a wall time in (the calendar's); the brand's when not given. */ atZone?: string; filter?: string; /** e.g. sr-only on a narrow toolbar, leaving the icon. */ labelClassName?: string; reelsOn?: boolean }) {
  const workspaceId = workspaceIdOf(base);
  const brandId = base.split("/brands/")[1];
  const choices = composeChoices(filter);
  const startChannel = choices[0]!.channel;
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [channel, setChannel] = useState(startChannel);
  const [goal, setGoal] = useState<ContentGoal>("newArrival");
  // In posting order. An AI draft starts from the first; the others stay for a change back.
  const [photos, setPhotos] = useState<LibraryPhoto[]>([]);
  const [direction, setDirection] = useState("");
  const [text, setText] = useState("");
  const [pinTitle, setPinTitle] = useState("");
  const [pinLink, setPinLink] = useState("");
  const [youtube, setYouTube] = useState<YouTubeDraft>(emptyYouTubeDraft);
  const [reel, setReel] = useState<ReelDraft>(emptyReelDraft);
  const [uploading, setUploading] = useState(false);
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // One id per opening: a double click or a retry after a dropped answer returns the same post instead of a second one.
  const [requestId, setRequestId] = useState("");
  const controlled = openProp !== undefined;
  const shown = controlled ? openProp : open;
  // The brand's zone (useBrandZone, UTC when unset), as the post panel's Date and time row. Until it is read, a typed
  // time can't be read in it: Create waits when a date is set.
  const bz = useBrandZone(base);
  const zone = bz.zone ?? bz.viewer;
  const zoneReady = bz.zone !== undefined && !bz.failed;

  function reset() {
    setChannel(startChannel);
    setGoal("newArrival");
    setPhotos([]);
    setDirection("");
    setText("");
    setPinTitle("");
    setPinLink("");
    setYouTube(emptyYouTubeDraft());
    setReel(emptyReelDraft());
    setWhen(at ? rezone(at, atZone ?? zone, zone) : "");
    setError("");
    setRequestId(crypto.randomUUID());
  }
  // Opened by the caller: start fresh, as the button does.
  useEffect(() => {
    if (controlled && openProp) reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset reads `at`, `atZone` and `startChannel`, listed; it is remade each render
  }, [controlled, openProp, at, atZone, startChannel]);

  // A channel that is by hand only without an account (LinkedIn): the server says which it is now. Until it has, or when
  // it can't be read, the form says nothing about it.
  const asks = canCreate && shown && !!CHANNEL_SPEC[channel as SpecChannel]?.handWhenUnconnected;
  const [handRead, setHandRead] = useState<{ channel: string; byHand: boolean } | null>(null);
  useEffect(() => {
    if (!asks) return;
    let live = true;
    request<{ channels: ChannelSummary[] }>(`${base}/content/summary`).then(
      (r) => live && setHandRead({ channel, byHand: postedByHand(channel, r.channels.find((c) => c.channel === channel)?.byHand) }),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [asks, base, channel]);

  if (!canCreate || !workspaceId || !brandId) return null;

  const choice = choices.find((c) => c.channel === channel) ?? choices[0]!;
  const both = choice.channel === INSTAGRAM_AND_FACEBOOK;
  const targets = channelsFor(choice.channel, photos.length);
  // Of two, the first is Instagram, the stricter one: the form counts and checks pictures by it.
  const written = targets[0] ?? null;
  const byHand = !both && (asks ? handRead?.channel === channel && handRead.byHand : postedByHand(choice.channel));
  const pin = choice.channel === "PINTEREST_PIN";
  const photo = photos[0] ?? null;
  const textLength = postedLength(choice.channel, text.trim());
  const textMax = counterMaxFor(written ?? choice.channel, textLength);
  const premium = premiumNote(choice.channel, textLength);
  // The server's own check (shared/content-limits.ts): what still stops the post, said under the form.
  const yt = choice.kind === "youtube";
  const isReel = choice.kind === "reel";
  // A new post's date is from now on (the server refuses a past one); empty is fine (No date).
  const whenAt = when ? instantOf(when, zone) : null;
  const dateProblem = !when ? null : !zoneReady ? (bz.failed ? "Couldn't read the business's time zone. Close and try again, or leave the date empty." : "Reading the business's time zone…") : wallProblem(when, zone) ?? (whenAt && whenAt.getTime() > Date.now() ? null : "Pick a date and time from now on, or leave it empty.");
  const problem = (uploading ? "Uploading the clip…" : yt ? youtubeDraftProblem(youtube) : isReel ? reelDraftProblem(reel) : written ? targets.map((c) => writtenPostProblem(c, { text, pinTitle, pinLink, photos: photos.length })).find(Boolean) ?? (both ? picturesProblem(written, photos.map((p) => p.key), []) : null) : photo ? null : "Choose a photo to draft the post.") ?? dateProblem;
  const creates = choice.kind === "ai" || choice.kind === "written" || yt || isReel;

  function change(next: boolean) {
    if (next) reset();
    if (controlled) onOpenChange?.(next);
    else setOpen(next);
  }

  async function submit() {
    if (!creates || problem || busy) return;
    setBusy(true);
    setError("");
    const scheduledFor = whenAt ? { scheduledFor: whenAt.toISOString() } : {};
    const body = yt
      ? { ...youtubeBody(youtube), ...scheduledFor, requestId }
      : isReel
      ? { ...reelBody(reel), ...scheduledFor, requestId }
      : written
      ? { channel: written, text: text.trim(), ...(pin ? { pinTitle: pinTitle.trim(), ...(pinLink.trim() ? { pinLink: pinLink.trim() } : {}) } : {}), photoKeys: photos.map((p) => p.key), ...scheduledFor, requestId }
      : { channel: choice.channel, goal, product: { title: photo!.title.trim() || "Product", photoKey: photo!.key }, ...(direction.trim() ? { direction: direction.trim() } : {}), ...scheduledFor, requestId };
    try {
      const { id } = await request<{ id: string }>(`${base}/content`, { method: "POST", body: JSON.stringify(body) });
      if (both) {
        // The Facebook post comes from the saved one. If that fails the saved one opens: its edit page adds Facebook, so
        // trying again here can't make a second Instagram post or two different texts.
        const added = await request(`${base}/content/${id}`, { method: "POST", body: JSON.stringify({ action: "addChannel" }) }).then(() => true, () => false);
        toast(added
          ? { title: "Created 2 posts: Instagram and Facebook", detail: "Each has its own approval.", tone: "success" }
          : { title: "The Instagram post is saved, the Facebook one isn’t", detail: "Open Edit on this post and press Add Facebook.", tone: "warning" });
      }
      change(false);
      onCreated(id);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 429 ? "You've made 60 posts today. Try again tomorrow." : errorMessage(e, "Couldn't start the post. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const count = (n: number, max: number, id: string, noted = false) => (
    <span id={id} className={cn("text-xs font-normal tabular-nums", n > max && !noted ? "text-destructive" : "text-muted-foreground")}>
      {n}/{max}
    </span>
  );
  const imageField = (
    <div className="flex flex-col gap-1.5 text-sm font-medium">
      <span>
        Product photo
      </span>
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- a signed library preview */}
        {photo && <img src={photo.url} alt={photo.title} className="size-14 rounded-md border border-border object-cover" />}
        <Button type="button" size="sm" variant="secondary" onClick={() => setPicking(true)}>
          {photo ? "Change" : "Choose"} photo
        </Button>
      </div>
      {photos.length > 1 && <p className="text-xs font-normal text-muted-foreground">Only the first of your {photos.length} pictures is used here.</p>}
    </div>
  );

  return (
    <>
      {controlled ? null : (
        <Button size="sm" onClick={() => change(true)}>
          <Plus aria-hidden="true" />
          <span className={labelClassName}>New post</span>
        </Button>
      )}
      <Dialog open={shown} onOpenChange={(o) => !busy && !uploading && change(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{choice.kind === "ai" ? "New product post" : choice.kind === "written" || yt ? both ? "New post for Instagram and Facebook" : `New ${choice.label} post` : `New ${choice.label}`}</DialogTitle>
            <DialogDescription>
              {choice.kind === "ai"
                ? "Pick a photo and what the post is for. We’ll draft it, then you review it."
                : choice.kind === "written" || yt
                  ? yt ? "Pick the video and write its title and description. It goes straight to approval; the quality check is optional." : both ? "Write it once. It makes a post on each, and each is approved and edited on its own." : "Write it here. It goes straight to approval; the quality check is optional."
                  : isReel ? "Write its caption and add your video, now or later. It goes straight to approval; the quality check is optional." : "This one is made in its own place."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            {choices.length > 1 && (
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Channel
                <select
                  value={choice.channel}
                  disabled={uploading}
                  onChange={(e) => {
                    setChannel(e.target.value);
                    // New post's request ids are shared across channels: a new channel is a new request, never a retry.
                    setRequestId(crypto.randomUUID());
                    setError("");
                  }}
                  className={selectClass}
                >
                  {choices.map((c) => <option key={c.channel} value={c.channel}>{c.label}</option>)}
                </select>
              </label>
            )}
            {isReel && <ReelPostFields base={base} value={reel} onChange={setReel} reelsOn={reelsOn && !uploading /* the link would close the dialog and lose the upload */} onBusy={setUploading} onLeave={() => change(false)} />}
            {choice.kind === "story" && <p className="text-sm text-muted-foreground">Stories are made in the mobile app; they show on this calendar once made.</p>}
            {choice.kind === "ai" && (
              <>
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                  Goal
                  <select value={goal} onChange={(e) => setGoal(e.target.value as ContentGoal)} className={selectClass}>
                    {CONTENT_GOALS.map((g) => <option key={g} value={g}>{CONTENT_GOAL_LABELS[g]}</option>)}
                  </select>
                </label>
                {imageField}
                <div className="flex flex-col gap-1.5 text-sm font-medium">
                  <label htmlFor="new-post-direction">
                    Direction <span className="font-normal text-muted-foreground">(optional)</span>
                  </label>
                  <Textarea id="new-post-direction" value={direction} maxLength={DIRECTION_MAX} onChange={(e) => setDirection(e.target.value)} placeholder="Anything the writer should know" aria-describedby="direction-count" />
                  <span id="direction-count" className="self-end text-xs font-normal text-muted-foreground">{direction.length}/{DIRECTION_MAX}</span>
                </div>
              </>
            )}
            {yt && <YouTubePostFields base={base} value={youtube} onChange={setYouTube} reelsOn={reelsOn} onBusy={setUploading} />}
            {written && (
              <>
                {byHand && (
                  <p className="rounded-lg bg-muted px-3 py-2 text-sm">
                    <span className="font-medium">Published by hand.</span> We can&rsquo;t post to {choice.label} for you: plan and approve it here, then post it on {choice.label} yourself and record it on the post.
                  </p>
                )}
                {pin && (
                  <div className="flex flex-col gap-1.5 text-sm font-medium">
                    <span className="flex justify-between">
                      <label htmlFor="new-post-pin-title">Pin title</label>
                      {count(pinTitle.trim().length, CAPTION_LIMITS.pinTitleMax, "pin-title-count")}
                    </span>
                    <Input id="new-post-pin-title" value={pinTitle} onChange={(e) => setPinTitle(e.target.value)} aria-describedby="pin-title-count" className="h-11" />
                  </div>
                )}
                <div className="flex flex-col gap-1.5 text-sm font-medium">
                  <span className="flex justify-between">
                    <label htmlFor="new-post-text">{pin ? "Description" : "Text"}</label>
                    {count(textLength, textMax, "text-count", !!premium)}
                  </span>
                  <Textarea id="new-post-text" value={text} onChange={(e) => setText(e.target.value)} rows={6} aria-describedby={premium ? "text-count text-premium" : "text-count"} />
                  {/* Always there, so a screen reader hears the note once, as the text passes 280. */}
                  <p id="text-premium" aria-live="polite" className={premium ? "text-xs font-normal text-warning-ink" : "sr-only"}>{premium}</p>
                </div>
                {pin && (
                  <div className="flex flex-col gap-1.5 text-sm font-medium">
                    <label htmlFor="new-post-pin-link">
                      Link <span className="font-normal text-muted-foreground">(where the pin leads)</span>
                    </label>
                    <Input id="new-post-pin-link" type="url" inputMode="url" placeholder="https://" value={pinLink} onChange={(e) => setPinLink(e.target.value)} className="h-11" aria-describedby="pin-link-help" />
                    <p id="pin-link-help" className="text-xs font-normal text-muted-foreground">Leave empty to lead to the brand&rsquo;s website. The board is planned on the post or chosen when it&rsquo;s scheduled.</p>
                  </div>
                )}
                <MediaManager
                  channel={both ? "INSTAGRAM_POST" : written} most={both ? 10 : undefined} quiet keys={photos.map((p) => p.key)} previews={Object.fromEntries(photos.map((p) => [p.key, p.url]))} workspaceId={workspaceId} brandId={brandId}
                  note={both ? <p className="text-xs text-muted-foreground">1 to 10 pictures, in the order shown here. With 2 or more, Instagram gets a carousel.</p> : photos.length || pin ? null : <p className="text-xs text-muted-foreground">Optional. Pictures are posted in the order shown here.</p>}
                  onChange={(keys, op) => setPhotos(keys.map((key) => [...photos, ...((op.kind === "add" && op.photos) || [])].find((p) => p.key === key) ?? { key, url: "", title: "", kind: null }))}
                />
              </>
            )}
            {creates && (
              <div className="flex flex-col gap-1">
                <DateTimeField label="Date and time (optional)" value={when} min={wallIn(new Date(), zone)} onChange={setWhen} zone={zone} viewer={bz.viewer} />
                <p className="text-xs text-muted-foreground">{when ? "You can change it later on the post." : "Empty: the post goes to No date. You can set a date later."}</p>
              </div>
            )}
            {creates && problem && <p id="new-post-problem" className="text-xs text-muted-foreground">{problem}</p>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {creates && <p className="text-sm text-muted-foreground">Cost: included in your plan</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy || uploading} onClick={() => change(false)}>
              {creates ? "Cancel" : "Close"}
            </Button>
            {creates && (
              <Button type="button" disabled={!!problem || busy} aria-describedby={problem ? "new-post-problem" : undefined} onClick={() => void submit()}>
                {busy && <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
                {choice.kind === "ai" ? (busy ? "Drafting…" : "Draft post") : busy ? "Saving…" : both ? "Create posts" : "Create post"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <LibraryPicker workspaceId={workspaceId} brandId={brandId} open={picking} onOpenChange={setPicking} selectedKey={photo?.key ?? null} canUpload title="Choose the product photo" onUse={(p) => setPhotos([p, ...photos.slice(1).filter((x) => x.key !== p.key)])} />
    </>
  );
}
