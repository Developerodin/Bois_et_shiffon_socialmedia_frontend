"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { LoaderCircle, Plus } from "lucide-react";
import { errorMessage, request } from "@/components/settings/api";
import { READ_ONCE, STOP_GONE, useBrandZone } from "@/components/shell/brand-zone";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlsoOn } from "@/components/workspace/also-on";
import type { ContentItem } from "@/components/workspace/content-panels";
import type { ReleaseSummary } from "@/components/workspace/post-review/review-state";
import { JOB_INTERVALS, useJob } from "@/components/workspace/use-job";
import { ChannelFields, useByHand, usePinBoards } from "@/components/workspace/written-post-fields";
import { calendarHref } from "@/lib/calendar-filter";
import { alsoOnPosts } from "@/lib/calendar-preview";
import { emptyWritten, newSaveIds, saveChannels, tickProblem, type SavedPost, type WrittenDraft } from "@/lib/new-post";
import { PLATFORM_LABEL } from "@/lib/platform-filter";
import { channelIcon, channelText, forFacebookToo } from "@/lib/post-labels";
import { CHANNEL_SPEC, channelForTick, POST_TICKS, postText, tickOfChannel, type PostTick, type SpecChannel } from "@/shared";

/**
 * The editor's Channels row: the post's others on other channels, and Add channel, which makes one more from the saved
 * draft (the server's addChannel). A reel is only marked for Facebook. `waits`: unsaved changes, which the new post
 * would miss. Nothing on a post without text and pictures (YouTube).
 */
export function AlsoOnChannel({ url, item, waits }: { url: string; item: ContentItem; waits: boolean }) {
  if (item.channel === "INSTAGRAM_REEL") return <ReelOnFacebook url={url} item={item} />;
  const from = CHANNEL_SPEC[item.channel as SpecChannel]?.media.kind === "pictures" ? tickOfChannel(item.channel) : null;
  return from && item.latest ? <AddChannel url={url} item={item} from={from} waits={waits} /> : null;
}

function ReelOnFacebook({ url, item }: { url: string; item: ContentItem }) {
  const [marked, setMarked] = useState(forFacebookToo(item));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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
        <Button type="button" variant="outline" className="min-h-11" disabled={busy} aria-describedby="ed-channels-help" onClick={() => void send()}>
          {busy ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : !marked && <Plus aria-hidden />}
          {marked ? "Remove Facebook" : "Add Facebook"}
        </Button>
      </div>
      <p id="ed-channels-help" className="text-xs text-muted-foreground">For now it is published on Instagram only: Facebook Reels are coming.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

const pickView = (d: Pick<ReleaseSummary, "alsoOn">) => d;
const pickItems = (d: { items: ContentItem[] }) => d.items;

function AddChannel({ url, item, from, waits }: { url: string; item: ContentItem; from: PostTick; waits: boolean }) {
  const base = url.split("/content/")[0]!;
  const { data: view, reload } = useJob(url, { pick: pickView as (d: never) => ReturnType<typeof pickView>, intervals: JOB_INTERVALS.publishing, done: READ_ONCE, stopOn: STOP_GONE });
  // The idea's other posts, only for a post that has an idea.
  const { data: list } = useJob(`${base}/content`, { pick: pickItems as (d: never) => ContentItem[], intervals: JOB_INTERVALS.always, done: READ_ONCE, stopOn: STOP_GONE, off: !item.opportunityId });
  const zone = useBrandZone(base).zone;
  const [adding, setAdding] = useState<PostTick | null>(null);
  const [made, setMade] = useState<(SavedPost & { tick: PostTick })[]>([]);
  const group = view?.alsoOn ?? [];
  const also = alsoOnPosts(list ?? [], item, group);
  const taken = [from, ...group.map((p) => tickOfChannel(p.channel)), ...made.map((m) => m.tick)];
  const free = POST_TICKS.filter((t) => !taken.includes(t));
  const last = made.at(-1);

  return (
    <section aria-labelledby="ed-channels-h" className="flex flex-col gap-2">
      <h3 id="ed-channels-h" className="text-sm font-medium">Channels</h3>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <span>{channelText(item)}</span>
        {free.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" className="min-h-11" disabled={waits} aria-describedby="ed-channels-help"><Plus aria-hidden /> Add channel</Button>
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
      <AlsoOn posts={also} zone={zone} href={(id) => calendarHref({}, id)} />
      {free.length > 0 && (
        <p id="ed-channels-help" className="text-xs text-muted-foreground">
          {waits ? "Save your changes first: the new post is made from the saved draft." : `Makes a post of its own from v${item.latest?.version}, with the same date, approved on its own.`}
        </p>
      )}
      <p aria-live="polite" className={last ? "text-sm" : "sr-only"}>
        {last && (
          <>
            {last.differs ? `This post already had one on ${PLATFORM_LABEL[last.tick]}. That one wasn’t changed, so the text you just wrote may not be in it.` : `${PLATFORM_LABEL[last.tick]} post made. It waits for approval.`}{" "}
            <Link href={calendarHref({}, last.id)} className="font-medium underline underline-offset-4">Open it</Link>
          </>
        )}
      </p>
      {adding && (
        <AddChannelDialog
          key={adding} base={base} item={item} from={from} tick={adding} onClose={() => setAdding(null)}
          onMade={(post) => {
            setMade((m) => [...m, { ...post, tick: adding }]);
            setAdding(null);
            void reload();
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
  const [busy, setBusy] = useState(false);
  const [shortening, setShortening] = useState(false);
  const [error, setError] = useState("");
  const [ids] = useState(newSaveIds);
  const unsure = useRef<Partial<Record<PostTick, string>>>({});
  const byHand = useByHand(base, [tick]);
  const pins = usePinBoards(base, [tick], NONE, true);
  const label = PLATFORM_LABEL[tick];
  const problem = tickProblem(draft, tick);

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
    if (post) onMade(post);
    else setError(r.failed[tick]!);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add {label}</DialogTitle>
          <DialogDescription>Makes a {label} post of its own, with this post&rsquo;s date. It is approved on its own.</DialogDescription>
        </DialogHeader>
        <fieldset disabled={busy || shortening} className="flex min-w-0 flex-col gap-4">
          <ChannelFields base={base} tick={tick} mode="add" id="add-channel-text" draft={draft} onDraft={setDraft} photos={photos} byHand={byHand(tick)} pins={pins} onBusy={setShortening} />
        </fieldset>
        {problem && <p id="add-channel-problem" className="text-xs text-muted-foreground">{problem}{tick === "instagram" && !photos.some((p) => /\.jpe?g$/i.test(p.key)) ? " Add one to this post first, and save it." : ""}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="button" disabled={!!problem || busy || shortening} aria-describedby={problem ? "add-channel-problem" : undefined} onClick={() => void add()}>
            {busy && <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" />}
            {busy ? "Adding…" : `Add ${label}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
