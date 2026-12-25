"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Plus, X } from "lucide-react";
import { Thumb } from "@/components/products/thumb";
import { LibraryPicker } from "@/components/library/library-picker";
import { ApiError, errorMessage, request } from "@/components/settings/api";
import { selectClass } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { calendarHref } from "@/lib/calendar-filter";
import { closingNote, composeChoices, emptyWritten, facebookReelWaits, newSaveIds, noPicturesNote, sameContent, saveChannels, standings, startTicks, ticksText, tickProblem, withPhotos, type MadeReel, type Saved, type SaveIds, type Unsure, type WrittenDraft } from "@/lib/new-post";
import { PLATFORM_LABEL } from "@/lib/platform-filter";
import { toast } from "@/components/ui/toast";
import { emptyReelDraft, ReelPostFields, reelBody, reelDraftProblem, type ReelChannel, type ReelDraft } from "@/components/workspace/reel-post-fields";
import { usePinBoards, WrittenPostFields } from "@/components/workspace/written-post-fields";
import { emptyYouTubeDraft, YouTubePostFields, youtubeBody, youtubeDraftProblem, type YouTubeDraft } from "@/components/workspace/youtube-post-fields";
import { workspaceIdOf } from "@/lib/plan-credits";
import { instantOf, wallIn } from "@/lib/zoned-time";
import { useBrandZone } from "@/components/shell/brand-zone";
import type { PickedProduct } from "@/components/workflow/product-picker";
import { DateTimeField, wallProblem } from "@/components/workspace/post-date-field";
import { CONTENT_GOALS, CONTENT_GOAL_LABELS, productName, type ContentGoal, type LibraryPhoto, type PostTick } from "@/shared";

const DIRECTION_MAX = 2000;

/** A wall time in `from` as the same instant's wall time in `to` (unchanged when it isn't one). */
const rezone = (wall: string, from: string, to: string) => {
  const at = wall ? instantOf(wall, from) : null;
  return at ? wallIn(at, to) : wall;
};

/**
 * "New post" for people who can create content. Instagram posts and carousels: a product photo, a goal and a note,
 * then the Creator drafts it. Their own words: the person ticks Instagram, Facebook, Threads, LinkedIn, X or Pinterest and
 * writes one text (within each channel's limits, shared with the server), which becomes a post on each, approved and
 * edited apart; when some can't be saved the dialog stays open and only those are tried again (saveChannels). YouTube:
 * the person picks a video (a Studio reel or an uploaded clip) and writes its title and description. An Instagram Reel: a
 * video they upload and its caption, straight to approval. A story points to where those are made.
 * With `open`/`onOpenChange` (the top bar's quick create) the caller opens it and no "New post" button shows; with
 * `onOpenChange` alone the button shows and the caller is told.
 * The optional date and time field always shows, in the brand's zone (UTC when the brand has none), with the viewer's
 * own time under it when different, as the post panel's Date and time row: `at` (a datetime-local
 * value; the calendar's empty day) fills it; empty, the post is made undated (No date).
 * `filter`: the calendar's channel filter (a channel or a group); the dialog offers that channel's choices and starts on
 * the first, with the calendar's channel ticked. Without it, every channel. `reelsOn`: the Reels pages are on, so a Reel links to them too.
 * `product`: the calendar's product filter. The post is linked to it unless it is taken off here (productId; an older server
 * makes the post without it).
 * `facebookReels`: the server makes Facebook Reels here (useFacebookReels). An Instagram Reel "also for Facebook" is then
 * two saves: the Instagram one, marked, then its Facebook Reel (addChannel). If the second fails, only it is tried again;
 * closed instead, the mark keeps the button that makes it on the post.
 */
export function NewPostDialog({ base, canCreate, onCreated, open: openProp, onOpenChange, at, atZone, filter, product, labelClassName, reelsOn = false, facebookReels = false }: { base: string; canCreate: boolean; onCreated: (id: string) => void; open?: boolean; onOpenChange?: (o: boolean) => void; at?: string; /** The zone `at` is a wall time in (the calendar's); the brand's when not given. */ atZone?: string; filter?: string; product?: PickedProduct; /** e.g. sr-only on a narrow toolbar, leaving the icon. */ labelClassName?: string; reelsOn?: boolean; facebookReels?: boolean }) {
  const workspaceId = workspaceIdOf(base);
  const brandId = base.split("/brands/")[1];
  const choices = composeChoices(filter, facebookReels);
  const startChannel = choices[0]!.channel;
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [channel, setChannel] = useState(startChannel);
  const [goal, setGoal] = useState<ContentGoal>("newArrival");
  // In posting order. An AI draft starts from the first; the others stay for a change back.
  const [photos, setPhotos] = useState<LibraryPhoto[]>([]);
  const [direction, setDirection] = useState("");
  const [ticks, setTicks] = useState<PostTick[]>(() => startTicks(filter));
  const [tab, setTab] = useState<PostTick | null>(null);
  const [written, setWritten] = useState<WrittenDraft>(emptyWritten);
  const [saved, setSaved] = useState<Saved>({});
  const [failed, setFailed] = useState<Partial<Record<PostTick, string>>>({});
  const [shortening, setShortening] = useState(false);
  const ids = useRef<SaveIds | null>(null);
  const [unsure, setUnsure] = useState<Unsure>({});
  // Tried again and still not known: these may be unticked, so one that always fails doesn't hold the others back.
  const [stuck, setStuck] = useState<readonly PostTick[]>([]);
  // Where keyboard focus goes once a save that keeps the dialog open has ended: the pressed button was disabled meanwhile.
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    if (busy || !focusNext.current) return;
    document.getElementById(focusNext.current)?.focus();
    focusNext.current = null;
  });
  const [youtube, setYouTube] = useState<YouTubeDraft>(emptyYouTubeDraft);
  const [reel, setReel] = useState<ReelDraft>(emptyReelDraft);
  // The saved Instagram Reel whose Facebook one is still to make. Nothing typed is sent again: that one is copied from it.
  const [reelSaved, setReelSaved] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [when, setWhen] = useState("");
  // Only that it was taken off is kept: the caller's object is a new one on each render and may get its name late.
  const [productOff, setProductOff] = useState(false);
  const forProduct = product && !productOff ? product : undefined;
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
    setTicks(startTicks(filter));
    setTab(null);
    setWritten(emptyWritten());
    setSaved({});
    setFailed({});
    setShortening(false);
    ids.current = newSaveIds();
    setUnsure({});
    setStuck([]);
    setYouTube(emptyYouTubeDraft());
    setReel(emptyReelDraft());
    setReelSaved(null);
    setWhen(at ? rezone(at, atZone ?? zone, zone) : "");
    setProductOff(false);
    setError("");
    setRequestId(crypto.randomUUID());
  }
  // Opened by the caller: start fresh, as the button does.
  useEffect(() => {
    if (controlled && openProp) reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset reads `at`, `atZone`, `startChannel` and `filter`, listed; it is remade each render
  }, [controlled, openProp, at, atZone, startChannel, filter]);

  const pins = usePinBoards(base, ticks, startTicks(filter), canCreate && shown && choices.find((c) => c.channel === channel)?.kind === "written");

  if (!canCreate || !workspaceId || !brandId) return null;

  const choice = choices.find((c) => c.channel === channel) ?? choices[0]!;
  const own = choice.kind === "written";
  const several = own && ticks.length > 1;
  // The pictures are kept once, with their links, for every kind of post.
  const draft: WrittenDraft = { ...written, photos: photos.map((p) => p.key) };
  const { done, maybe, not } = standings(ticks, saved, unsure);
  const left = ticks.filter((t) => !saved[t]);
  const partly = own && done.length > 0;
  /** Sent at least once with something saved, or perhaps. */
  const tried = partly || (own && maybe.length > 0);
  const unticking = several ? stuck.filter((t) => maybe.includes(t) && ticks.includes(t)) : [];
  const bare = own ? noPicturesNote(draft, left) : null;
  const ownError = ticks.flatMap((t) => (failed[t] ? [several ? `${PLATFORM_LABEL[t]}: ${failed[t]}` : failed[t]] : [])).join(" ");
  const changeDraft = (next: WrittenDraft) => {
    setWritten(next);
    // What was said about a channel goes once what it would be sent changes.
    setFailed((f) => Object.fromEntries(Object.entries(f).filter(([t]) => sameContent(draft, next, t as PostTick))));
  };
  const changePhotos = (next: LibraryPhoto[]) => {
    setPhotos(next);
    changeDraft(withPhotos(draft, next.map((p) => p.key)));
  };
  const photo = photos[0] ?? null;
  // The server's own check (shared/content-limits.ts): what still stops the post, said under the form.
  const yt = choice.kind === "youtube";
  const isReel = choice.kind === "reel";
  const reelChannel = choice.channel as ReelChannel;
  const reelTwice = isReel && facebookReels && choice.channel === "INSTAGRAM_REEL" && reel.alsoFacebook;
  // A new post's date is from now on (the server refuses a past one); empty is fine (No date).
  const whenAt = when ? instantOf(when, zone) : null;
  const dateProblem = !when ? null : !zoneReady ? (bz.failed ? "Couldn't read the business's time zone. Close and try again, or leave the date empty." : "Reading the business's time zone…") : wallProblem(when, zone) ?? (whenAt && whenAt.getTime() > Date.now() ? null : "Pick a date and time from now on, or leave it empty.");
  const ownProblem = () => {
    if (!ticks.length) return "Choose at least one channel.";
    for (const t of left) {
      const p = tickProblem(draft, t);
      if (p) return several ? `${PLATFORM_LABEL[t]}: ${p}` : p;
    }
    return null;
  };
  const problem = reelSaved ? null : (uploading ? "Uploading the clip…" : yt ? youtubeDraftProblem(youtube) : isReel ? reelDraftProblem(reel, reelChannel) : own ? ownProblem() : photo ? null : "Choose a photo to draft the post.") ?? (partly ? null : dateProblem);
  const creates = choice.kind === "ai" || own || yt || isReel;

  function change(next: boolean) {
    if (next) reset();
    onOpenChange?.(next);
    if (!controlled) setOpen(next);
  }

  /** Every ticked channel has its post: said when there are several, or when one unticked may be there too; then the first one opens. */
  function finish(all: Saved, open: Unsure) {
    const made = ticks.filter((t) => all[t]);
    if (standings(ticks, all, open).maybe.length) toast({ ...closingNote(ticks, all, open)!, href: calendarHref({}), tone: "warning" });
    else if (made.length > 1) toast({ title: `Created ${made.length} posts: ${ticksText(made)}`, detail: "Each has its own approval.", tone: "success" });
    change(false);
    onCreated(all[made[0]!]!.id);
  }

  /** Closed by the person: what is saved stays, and is told apart from what isn't. */
  function close() {
    if (partly && !left.length) return finish(saved, unsure);
    if (reelSaved) toast({ title: "Instagram Reel saved. Its Facebook Reel isn’t confirmed.", detail: "Open the Instagram Reel: if it has no Facebook one yet, press Make the Facebook Reel there.", href: calendarHref({}, reelSaved), tone: "warning" });
    const note = own && closingNote(ticks, saved, unsure);
    if (note) toast({ ...note, href: calendarHref({}, done[0] && saved[done[0]]!.id), tone: "warning" });
    change(false);
  }

  async function submitOwn() {
    setBusy(true);
    setError("");
    setFailed({});
    const sent: Unsure = { ...unsure };
    const r = await saveChannels({
      draft, ticks, saved, ids: ids.current!, unsure: sent, scheduledFor: whenAt?.toISOString(), productId: forProduct?.id,
      post: (id, body) => request(id ? `${base}/content/${encodeURIComponent(id)}` : `${base}/content`, { method: "POST", body: JSON.stringify(body) }),
    });
    setBusy(false);
    // Anything to tell keeps the dialog open: a channel that failed, or one whose post may lack the last changes.
    if (ticks.every((t) => r.saved[t] && !r.saved[t].differs)) return finish(r.saved, sent);
    setSaved(r.saved);
    setUnsure(sent);
    setStuck([...stuck, ...ticks.filter((t) => t in unsure && r.failed[t])]);
    setFailed(r.failed);
    const look = ticks.find((t) => r.failed[t]);
    if (look) setTab(look);
    focusNext.current = look && several ? `new-post-tab-${look}` : "new-post-submit";
  }

  /** The saved Instagram Reel's Facebook one. The server finds one already made, so a retry never makes a second. */
  async function submitFacebookReel(id: string) {
    try {
      const made = await request<MadeReel>(`${base}/content/${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify({ action: "addChannel", tick: "facebook" }) });
      if (made.needsClip) toast({ title: `Instagram Reel saved. ${facebookReelWaits(made.needsClip)}`, href: calendarHref({}, made.id), tone: "warning" });
      else toast({ title: `Created 2 posts: ${ticksText(["instagram", "facebook"])}`, detail: "Each has its own approval.", tone: "success" });
      change(false);
      onCreated(id);
    } catch (e) {
      setReelSaved(id);
      setError(errorMessage(e, "Couldn’t save the post. Try again."));
      focusNext.current = "new-post-submit";
    }
  }

  async function submit() {
    if (!creates || problem || busy || shortening) return;
    if (own) return left.length ? submitOwn() : finish(saved, unsure);
    setBusy(true);
    setError("");
    if (reelSaved) {
      await submitFacebookReel(reelSaved);
      return setBusy(false);
    }
    const extras = { ...(whenAt ? { scheduledFor: whenAt.toISOString() } : {}), ...(forProduct ? { productId: forProduct.id } : {}), requestId };
    const body = yt
      ? { ...youtubeBody(youtube), ...extras }
      : isReel
      ? { ...reelBody(reel, reelChannel), ...extras }
      : { channel: choice.channel, goal, product: { title: photo!.title.trim() || "Product", photoKey: photo!.key }, ...(direction.trim() ? { direction: direction.trim() } : {}), ...extras };
    try {
      const { id } = await request<{ id: string }>(`${base}/content`, { method: "POST", body: JSON.stringify(body) });
      if (reelTwice) return await submitFacebookReel(id);
      change(false);
      onCreated(id);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 429 ? "You've made 60 posts today. Try again tomorrow." : errorMessage(e, "Couldn't start the post. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const imageField = (
    <div className="flex flex-col gap-1.5 text-sm font-medium">
      <span>
        Product photo
      </span>
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- a signed library preview */}
        {photo && <img src={photo.smallUrl ?? photo.url} alt={photo.title} className="size-14 rounded-md border border-border object-cover" />}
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
      <Dialog open={shown} onOpenChange={(o) => !busy && !uploading && (o ? change(true) : close())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{choice.kind === "ai" ? "New product post" : own ? several ? `New post for ${ticks.length} channels` : ticks[0] ? `New ${PLATFORM_LABEL[ticks[0]]} post` : "New post" : yt ? `New ${choice.label} post` : `New ${choice.label}`}</DialogTitle>
            <DialogDescription>
              {choice.kind === "ai"
                ? "Pick a photo and what the post is for. We’ll draft it, then you review it."
                : own || yt
                  ? yt ? "Pick the video and write its title and description. It goes straight to approval; the quality check is optional." : several ? "Write it once. It makes a post on each, and each is approved and edited on its own." : "Write it here. It goes straight to approval; the quality check is optional."
                  : isReel ? "Write its caption and add your video, now or later. It goes straight to approval; the quality check is optional." : "This one is made in its own place."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            {choices.length > 1 && (
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Channel
                <select
                  value={choice.channel}
                  disabled={uploading || busy || shortening || tried || !!reelSaved}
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
            {isReel && <fieldset disabled={!!reelSaved || (reelTwice && busy)} className="flex min-w-0 flex-col gap-4"><ReelPostFields base={base} channel={reelChannel} facebookReels={facebookReels} value={reel} onChange={setReel} reelsOn={reelsOn && !uploading /* the link would close the dialog and lose the upload */} onBusy={setUploading} onLeave={() => change(false)} /></fieldset>}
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
            {own && (
              <WrittenPostFields
                base={base} workspaceId={workspaceId} brandId={brandId} ticks={ticks} onTicks={setTicks} draft={draft} onDraft={changeDraft} photos={photos} onPhotos={changePhotos}
                tab={tab} onTab={setTab} saved={saved} unsure={unsure} stuck={stuck} failed={failed} pins={pins} disabled={busy || shortening} onBusy={setShortening}
              />
            )}
            {creates && forProduct && (
              <div className="flex flex-col gap-1.5 text-sm font-medium">
                <span>Product</span>
                <div className="flex max-w-full items-center gap-1.5 self-start rounded-full border border-control/50 bg-accent py-0.5 pr-1 pl-0.5 text-xs">
                  <Thumb url={forProduct.imageUrl} />
                  <span className="min-w-0 truncate">{productName(forProduct.title)}</span>
                  <button type="button" onClick={() => setProductOff(true)} disabled={busy || partly || !!reelSaved} aria-label={`Remove ${productName(forProduct.title)}`} className="flex size-7 shrink-0 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 pointer-coarse:size-11">
                    <X aria-hidden className="size-3.5" />
                  </button>
                </div>
                <p className="text-xs font-normal text-muted-foreground">From the calendar&rsquo;s filter. The post is linked to it.</p>
              </div>
            )}
            {creates && (
              <div className="flex flex-col gap-1">
                <DateTimeField label="Date and time (optional)" value={when} min={wallIn(new Date(), zone)} onChange={setWhen} zone={zone} viewer={bz.viewer} disabled={busy || partly || !!reelSaved} />
                <p className="text-xs text-muted-foreground">{partly && left.length && whenAt ? (whenAt.getTime() > Date.now() ? "The posts still to save get the date of the saved ones." : "This time has passed, so the posts still to save go to No date. You can set a date later.") : when ? "You can change it later on the post." : "Empty: the post goes to No date. You can set a date later."}</p>
              </div>
            )}
            {creates && problem && <p id="new-post-problem" className="text-xs text-muted-foreground">{problem}</p>}
            {bare && <p role="status" className="text-xs text-warning-ink">{bare}</p>}
            {tried && <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">{partly && `Saved: ${ticksText(done)}.`}{partly && not.length ? ` Not saved yet: ${ticksText(not)}.` : ""}{maybe.length ? ` ${ticksText(maybe)} may have been saved: ${maybe.some((t) => ticks.includes(t)) ? `press Try again, ${unticking.length ? `untick ${ticksText(unticking)} to save the others, ` : ""}or ` : ""}check the calendar.` : ""}{partly && left.length ? ` Closing keeps the saved ${done.length > 1 ? "posts" : "post"}.` : ""}{ticks.some((t) => saved[t]?.differs) ? ` ${ticksText(ticks.filter((t) => saved[t]?.differs))} already had its post, so what you changed since may not be in it: open it to check.` : ""}</p>}
            {reelSaved && <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">Instagram Reel saved. Its Facebook Reel isn&rsquo;t confirmed yet: press Try again. Closing keeps the Instagram Reel, and you can make the Facebook one later from it.</p>}
            {(own ? ownError : error) && <p role="alert" className="text-sm text-destructive">{own ? ownError : error}</p>}
            {creates && <p className="text-sm text-muted-foreground">Cost: included in your plan</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy || uploading} onClick={close}>
              {creates && !tried && !reelSaved ? "Cancel" : "Close"}
            </Button>
            {creates && (
              <Button id="new-post-submit" type="button" disabled={!!problem || busy || shortening} aria-describedby={problem ? "new-post-problem" : undefined} onClick={() => void submit()}>
                {busy && <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
                {choice.kind === "ai" ? (busy ? "Drafting…" : "Draft post") : busy ? "Saving…" : partly && !left.length ? "Done" : partly || reelSaved || ticks.some((t) => t in unsure) ? "Try again" : reelTwice ? "Create 2 posts" : several ? `Create ${ticks.length} posts` : "Create post"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <LibraryPicker workspaceId={workspaceId} brandId={brandId} open={picking} onOpenChange={setPicking} selectedKey={photo?.key ?? null} canUpload title="Choose the product photo" onUse={(p) => changePhotos([p, ...photos.slice(1).filter((x) => x.key !== p.key)])} />
    </>
  );
}
