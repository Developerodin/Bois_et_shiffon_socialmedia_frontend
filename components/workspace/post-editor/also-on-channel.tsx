"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { LoaderCircle, Plus } from "lucide-react";
import { ApiError, errorMessage, request } from "@/components/settings/api";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { READ_ONCE, STOP_GONE, useBrandZone } from "@/components/shell/brand-zone";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlsoOn } from "@/components/workspace/also-on";
import type { ContentItem } from "@/components/workspace/content-panels";
import type { AlsoOnPost, ReleaseSummary } from "@/components/workspace/post-review/review-state";
import { JOB_INTERVALS, useJob } from "@/components/workspace/use-job";
import { ChannelFields, useByHand, usePinBoards } from "@/components/workspace/written-post-fields";
import { calendarHref } from "@/lib/calendar-filter";
import { alsoOnPosts } from "@/lib/calendar-preview";
import { emptyWritten, facebookReelWaits, newSaveIds, noPicturesNote, saveChannels, tickProblem, type MadeReel, type SavedPost, type Unsure, type WrittenDraft } from "@/lib/new-post";
import { PLATFORM_LABEL } from "@/lib/platform-filter";
import { channelIcon, channelText, forFacebookToo } from "@/lib/post-labels";
import { CHANNEL_SPEC, channelForTick, POST_TICKS, postText, tickOfChannel, type PostTick, type SpecChannel } from "@/shared";

/**
 * The editor's Channels row: the post's others on other channels, and Add channel, which makes one more from the saved
 * draft (the server's addChannel). A reel has only Facebook to go to (ReelOnFacebook). `waits`: unsaved changes, which the new post
 * would miss. Nothing on a post without text and pictures (YouTube). Also under a row of the calendar's day planner, for a
 * post canCopy takes: `heading` fits its title in there, `onMade` tells it a post was made, `after` is what it says after
 * "It waits for approval." instead of the link to it, `onOpen` opens the others in place, and its own button already said
 * Copy, so the list of channels opens by itself (`offer`).
 */
export function AlsoOnChannel({ url, item, waits, heading, onMade, after, onOpen, offer }: { url: string; item: ContentItem; waits: boolean; heading?: "h5"; onMade?: () => void; after?: (made: Made) => ReactNode; onOpen?: (id: string) => void; offer?: boolean }) {
  if (item.channel === "INSTAGRAM_REEL") return <ReelOnFacebook url={url} item={item} waits={waits} />;
  const from = copiesFrom(item);
  return from && item.latest ? <AddChannel url={url} item={item} from={from} waits={waits} heading={heading} onMade={onMade} after={after} onOpen={onOpen} offer={offer} /> : null;
}

/** A post made here; `differs`: the channel already had one, left as it was. */
type Made = SavedPost & { tick: PostTick };
const copiesFrom = (item: ContentItem): PostTick | null => (CHANNEL_SPEC[item.channel as SpecChannel]?.media.kind === "pictures" ? tickOfChannel(item.channel) : null);
/** Whether AlsoOnChannel can copy this post now, published ones included: text and pictures, a draft, and nothing the server would refuse. */
export const canCopy = (item: ContentItem): boolean => !!copiesFrom(item) && !!item.latest && copyStop(item) === null;
/** A copy takes the post's date only while that is still to come (the server's laterDate). */
const dateToCome = (item: ContentItem) => !!item.scheduledFor && Date.parse(item.scheduledFor) > Date.now();

/**
 * A reel's Channels row. Where the server makes Facebook Reels (its answer says so) the button makes this one's; a reel
 * from the Reels studio can't be copied, and elsewhere a reel is only marked for Facebook, as before.
 */
function ReelOnFacebook({ url, item, waits }: { url: string; item: ContentItem; waits: boolean }) {
  const { data: view, reload } = useJob(url, { pick: pickView as (d: never) => ReturnType<typeof pickView>, intervals: JOB_INTERVALS.publishing, done: READ_ONCE, stopOn: STOP_GONE });
  const zone = useBrandZone(url.split("/content/")[0]!).zone;
  const [marked, setMarked] = useState(forFacebookToo(item));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const makes = view?.facebookReels === true && !item.studio;

  async function send() {
    setBusy(true);
    setError("");
    try {
      await request(url, { method: "POST", body: JSON.stringify({ action: "addChannel", off: marked }) });
      setMarked(!marked);
    } catch (e) {
      setError(errorMessage(e, "Couldn't add Facebook. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="ed-channels-h" className="flex flex-col gap-2">
      <h3 id="ed-channels-h" className="text-sm font-medium">Channels</h3>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <span>{channelText({ channel: item.channel, brief: { alsoFacebook: marked } })}</span>
        {(!makes || marked) && (
          <Button type="button" variant="outline" className="min-h-11" disabled={busy} aria-describedby={makes ? undefined : "ed-channels-help"} onClick={() => void send()}>
            {busy ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : !marked && <Plus aria-hidden />}
            {marked ? "Remove Facebook" : "Add Facebook"}
          </Button>
        )}
      </div>
      {makes ? (
        <>
          <AlsoOn posts={view.alsoOn ?? []} zone={zone} href={(id) => calendarHref({}, id)} />
          <MakeFacebookReel url={url} item={item} waits={waits} marked={marked} alsoOn={view.alsoOn} onMade={() => { setMarked(false); void reload(); }} />
        </>
      ) : (
        <p id="ed-channels-help" className="text-xs text-muted-foreground">For now it is published on Instagram only: Facebook Reels are coming.</p>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

/**
 * The button that makes an Instagram Reel's Facebook one from its saved draft (addChannel), on the edit page and in the
 * drawer (a published reel has no edit page). It stays on a marked reel that has its Facebook post already (the server
 * stopped in between): pressing it finds that post and takes the mark off. What it made stays shown until the page or
 * the post changes; pressed twice, the server makes one.
 */
export function MakeFacebookReel({ url, item, waits = false, marked, alsoOn, lead, onMade }: { url: string; item: ContentItem; waits?: boolean; marked: boolean; alsoOn?: readonly AlsoOnPost[]; /** Said above the button. */ lead?: string; onMade: () => void }) {
  const carried = item.status === "AWAITING_APPROVAL" && (item.latest?.body as { videoCarried?: boolean } | undefined)?.videoCarried;
  const stop = copyStop(item) ?? (carried ? "Approve this post first: its video is from an earlier draft." : waits ? SAVE_FIRST : null);
  return (
    <MakeCopy<MadeReel>
      url={url} body={{ action: "addChannel", tick: "facebook", version: item.latest?.version }} label="Make the Facebook Reel" lead={lead} there={!marked && hasFacebook(alsoOn)}
      note={stop ?? `Makes a post of its own from v${item.latest?.version}, ${dateToCome(item) ? "with the same date, " : ""}approved on its own.`} stopped={!!stop} failed="Couldn’t save the post. Try again."
      said={(made) => (made.needsClip ? facebookReelWaits(made.needsClip) : made.repeated ? "This post already had one on Facebook. That one wasn’t changed." : "Facebook Reel made. It waits for approval.")}
      onMade={onMade}
    />
  );
}

/**
 * The button that makes a finished Instagram story's Facebook one, with the same frames (copyToFacebook): in the drawer,
 * as a story has no edit page. `onChanged`: a copy was made, or the story has a newer draft than the one shown.
 */
export function MakeFacebookStory({ url, item, alsoOn, onChanged }: { url: string; item: ContentItem; alsoOn?: readonly AlsoOnPost[]; onChanged: () => void }) {
  const stop = NOT_READY.includes(item.status) ? "This story isn’t ready to copy: it must be waiting for approval or approved." : null;
  return (
    <MakeCopy<{ id: string; repeated?: boolean }>
      url={url} body={{ action: "copyToFacebook", version: item.latest?.version }} label="Make a Facebook copy" there={hasFacebook(alsoOn)}
      note={stop ?? `Makes a Facebook story of its own with the frames of v${item.latest?.version}, ${dateToCome(item) ? "with the same date, " : ""}approved on its own.`} stopped={!!stop} failed="Couldn’t make the copy. Try again."
      said={(made) => (made.repeated ? "This story already had one on Facebook. That one wasn’t changed." : "Facebook copy made. It is being checked, then it waits for approval.")}
      onMade={onChanged}
      onFailed={(e) => {
        if (!(e instanceof ApiError && e.code === "story.stale")) return;
        onChanged();
        return "This story has a newer draft, shown now. Check it, then copy it.";
      }}
    />
  );
}

const hasFacebook = (alsoOn: readonly AlsoOnPost[] = []) => alsoOn.some((p) => tickOfChannel(p.channel) === "facebook");

/** One button that makes a post's Facebook one, then says so and leads to it. `there`: it has one, so no button; `note`: under the button, why it is off when `stopped`. */
function MakeCopy<T extends { id: string }>({ url, body, label, lead, there, note, stopped, failed, said, onMade, onFailed }: { url: string; body: object; label: string; lead?: string; there: boolean; note: string; stopped: boolean; failed: string; said: (made: T) => string; onMade: () => void; /** May answer with its own words for the reason. */ onFailed?: (e: unknown) => string | undefined }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [made, setMade] = useState<T | null>(null);
  const link = useRef<HTMLAnchorElement>(null);
  // The pressed button is gone: focus goes to what it made.
  useEffect(() => {
    if (made) link.current?.focus();
  }, [made]);
  if (!made && there) return null;

  async function make() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setMade(await request<T>(url, { method: "POST", body: JSON.stringify(body) }));
      onMade();
    } catch (e) {
      setError(onFailed?.(e) ?? errorMessage(e, failed));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2 text-sm">
      {!made && (
        <>
          {lead && <p>{lead}</p>}
          <Button type="button" variant="outline" className="min-h-11" disabled={busy || stopped} aria-describedby={id} onClick={() => void make()}>
            {busy ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : <Plus aria-hidden />} {label}
          </Button>
          <p id={id} className="text-xs text-muted-foreground">{note}</p>
        </>
      )}
      <p aria-live="polite" className={made ? undefined : "sr-only"}>
        {made && (
          <>
            {said(made)}{" "}
            <Link ref={link} href={calendarHref({}, made.id)} className="font-medium underline underline-offset-4">Open it</Link>
          </>
        )}
      </p>
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  );
}

/** Drafts the server won't copy (its addChannel): known here, so nobody writes or shortens a text for nothing. */
const NOT_READY = ["PLANNED", "BRIEF_READY", "DRAFT_REVIEW", "BLOCKED", "REJECTED", "CANCELLED"];
/** Why the server wouldn't copy the saved draft now, or null. */
const copyStop = (item: ContentItem): string | null =>
  NOT_READY.includes(item.status) ? "This post isn’t ready to copy: it must be waiting for approval or approved."
    : item.status === "AWAITING_APPROVAL" && item.latest?.body.needsConfirmation?.length ? "Approve this post first: it has claims to confirm." : null;
const SAVE_FIRST = "Save your changes first: the new post is made from the saved draft.";

const pickView = (d: Pick<ReleaseSummary, "alsoOn"> & { facebookReels?: boolean }) => d;
const pickItems = (d: { items: ContentItem[] }) => d.items;

function AddChannel({ url, item, from, waits, heading: Heading = "h3", onMade, after, onOpen, offer = false }: { url: string; item: ContentItem; from: PostTick; waits: boolean; heading?: "h3" | "h5"; onMade?: () => void; after?: (made: Made) => ReactNode; onOpen?: (id: string) => void; offer?: boolean }) {
  const base = url.split("/content/")[0]!;
  const { data: view, reload } = useJob(url, { pick: pickView as (d: never) => ReturnType<typeof pickView>, intervals: JOB_INTERVALS.publishing, done: READ_ONCE, stopOn: STOP_GONE });
  // The idea's other posts, only for a post that has an idea.
  const { data: list } = useJob(`${base}/content`, { pick: pickItems as (d: never) => ContentItem[], intervals: JOB_INTERVALS.always, done: READ_ONCE, stopOn: STOP_GONE, off: !item.opportunityId });
  const zone = useBrandZone(base).zone;
  const [adding, setAdding] = useState<PostTick | null>(null);
  const [made, setMade] = useState<Made[]>([]);
  const group = view?.alsoOn ?? [];
  const also = alsoOnPosts(list ?? [], item, group);
  const taken = [from, ...group.map((p) => tickOfChannel(p.channel)), ...made.map((m) => m.tick)];
  const free = POST_TICKS.filter((t) => !taken.includes(t));
  const last = made.at(-1);
  const notReady = copyStop(item);
  const [choosing, setChoosing] = useState(false);
  // Once, when it is known which channels are left.
  const offered = useRef(!offer);
  const canOffer = !!view && free.length > 0 && !waits && !notReady;
  useEffect(() => {
    if (offered.current || !canOffer) return;
    offered.current = true;
    setChoosing(true);
  }, [canOffer]);

  return (
    <section aria-labelledby="ed-channels-h" className="flex flex-col gap-2">
      <Heading id="ed-channels-h" className="text-sm font-medium">Channels</Heading>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <span>{channelText(item)}</span>
        {free.length > 0 && (
          <DropdownMenu open={choosing} onOpenChange={setChoosing}>
            <DropdownMenuTrigger asChild>
              <Button id="ed-channels-add" type="button" variant="outline" className="min-h-11" disabled={waits || !!notReady} aria-describedby="ed-channels-help"><Plus aria-hidden /> {offer ? "Choose a channel" : "Add channel"}</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {free.map((t) => {
                const Icon = channelIcon(channelForTick(t, 0));
                return <DropdownMenuItem key={t} onSelect={() => setAdding(t)}><Icon aria-hidden />{PLATFORM_LABEL[t]}</DropdownMenuItem>;
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <AlsoOn posts={also} zone={zone} href={(id) => calendarHref({}, id)} onOpen={onOpen} />
      {free.length > 0 && (
        <p id="ed-channels-help" className="text-xs text-muted-foreground">
          {notReady ?? (waits ? SAVE_FIRST : `Makes a post of its own from v${item.latest?.version}, ${dateToCome(item) ? "with the same date" : "without a date yet"}, approved on its own.`)}
        </p>
      )}
      <p aria-live="polite" className={last && !adding ? "text-sm" : "sr-only"}>
        {last && !adding && (
          <>
            {last.differs ? `This post already had one on ${PLATFORM_LABEL[last.tick]}. That one wasn’t changed, so the text you just wrote may not be in it.` : `${PLATFORM_LABEL[last.tick]} post made. It waits for approval.`}{" "}
            {after ? after(last) : <Link id="ed-channels-made" href={calendarHref({}, last.id)} className="font-medium underline underline-offset-4">Open it</Link>}
          </>
        )}
      </p>
      {adding && (
        <AddChannelDialog
          key={adding} base={base} item={item} from={from} tick={adding} onClose={() => setAdding(null)}
          onMade={(post) => {
            setMade((m) => [...m, { ...post, tick: adding }]);
            // Already there: the form stays, so what was written can still be copied.
            if (!post.differs) setAdding(null);
            void reload();
            onMade?.();
          }}
        />
      )}
    </section>
  );
}

const NONE: readonly PostTick[] = [];

/** One more channel for a saved post: its text as it would be posted, to change or shorten for that channel, with its pictures and a pin's fields. */
function AddChannelDialog({ base, item, from, tick, onClose, onMade }: { base: string; item: ContentItem; from: PostTick; tick: PostTick; onClose: () => void; onMade: (post: SavedPost) => void }) {
  const latest = item.latest!;
  const photos = (latest.body.photoKeys ?? []).map((key, n) => ({ key, url: latest.photoUrls?.[n] ?? "" }));
  const [draft, setDraft] = useState<WrittenDraft>(() => ({ ...emptyWritten(), text: postText(latest.body), photos: photos.map((p) => p.key) }));
  // Leaving the page or going Back asks first; Cancel and Esc just close, as before.
  useUnsavedGuard(draft.text !== postText(latest.body), { bar: false });
  const [busy, setBusy] = useState(false);
  const [shortening, setShortening] = useState(false);
  const [error, setError] = useState("");
  const [ids] = useState(newSaveIds);
  const [there, setThere] = useState<string | null>(null);
  const unsure = useRef<Unsure>({});
  // Adding disables the pressed button: when the form stays open, focus goes back to the one that is left.
  const refocus = useRef(false);
  useEffect(() => {
    if (busy || !refocus.current) return;
    refocus.current = false;
    document.getElementById(there ? "add-channel-close" : "add-channel-go")?.focus();
  });
  const { byHand, premium } = useByHand(base, [tick]);
  const pins = usePinBoards(base, [tick], NONE, true);
  const label = PLATFORM_LABEL[tick];
  const problem = tickProblem(draft, tick);
  const bare = noPicturesNote(draft, [tick]);

  async function add() {
    if (problem || busy || shortening) return;
    setBusy(true);
    setError("");
    const r = await saveChannels({
      draft, ticks: [tick], saved: { [from]: { id: item.id, differs: false } }, ids, unsure: unsure.current,
      post: (_id, body) => request(`${base}/content/${encodeURIComponent(item.id)}`, { method: "POST", body: JSON.stringify({ ...body, version: latest.version }) }),
    });
    setBusy(false);
    const post = r.saved[tick];
    if (post) {
      if (post.differs) setThere(post.id);
      onMade(post);
    } else setError(tick in unsure.current ? `${r.failed[tick]} It may have been saved: press Add ${label} again, or check the calendar.` : r.failed[tick]!);
    refocus.current = true;
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        onCloseAutoFocus={(e) => {
          // It was opened from a menu that is gone: back to Add channel, or without a channel left to the post just made.
          e.preventDefault();
          (document.getElementById("ed-channels-add") ?? document.getElementById("ed-channels-made"))?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Add {label}</DialogTitle>
          <DialogDescription>Makes a post of its own on {label}, {dateToCome(item) ? <>with this post&rsquo;s date</> : "without a date yet"}. It is approved on its own.</DialogDescription>
        </DialogHeader>
        <fieldset disabled={busy || shortening} className="flex min-w-0 flex-col gap-4">
          <ChannelFields base={base} tick={tick} mode="add" id="add-channel-text" draft={draft} onDraft={setDraft} photos={photos} byHand={byHand(tick)} premium={premium} pins={pins} onBusy={setShortening} />
        </fieldset>
        {problem && <p id="add-channel-problem" className="text-xs text-muted-foreground">{problem}{tick === "instagram" && !photos.some((p) => /\.jpe?g$/i.test(p.key)) ? " Add one to this post first, and save it." : ""}</p>}
        {bare && <p role="status" className="text-xs text-warning-ink">{bare}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {there && (
          <p role="alert" className="text-sm text-warning-ink">
            This post already had one on {label}. That one wasn&rsquo;t changed. Copy what you need from here before you close.{" "}
            <Link href={calendarHref({}, there)} target="_blank" className="font-medium underline underline-offset-4">Open that post<span className="sr-only"> (in a new tab)</span></Link>
          </p>
        )}
        <DialogFooter>
          <Button id="add-channel-close" type="button" variant="outline" disabled={busy} onClick={onClose}>{there ? "Close" : "Cancel"}</Button>
          {!there && <Button id="add-channel-go" type="button" disabled={!!problem || busy || shortening} aria-describedby={problem ? "add-channel-problem" : undefined} onClick={() => void add()}>
            {busy && <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" />}
            {busy ? "Adding…" : `Add ${label}`}
          </Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
