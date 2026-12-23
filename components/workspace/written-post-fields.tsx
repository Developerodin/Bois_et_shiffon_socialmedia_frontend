"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { request } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { PillTabs } from "@/components/ui/pill-tabs";
import { Textarea } from "@/components/ui/textarea";
import { ToggleChip } from "@/components/ui/toggle-chip";
import { ChannelText } from "@/components/workspace/channel-text";
import { PictureChoice } from "@/components/workspace/picture-choice";
import { PinFields, usePinAccounts } from "@/components/workspace/pin-fields";
import { MediaManager } from "@/components/workspace/post-editor/media-manager";
import { calendarHref } from "@/lib/calendar-filter";
import { asksPictures, channelFor, editOwn, followShared, keepPictures, keysFor, textFor, tickProblem, undoShortened, takeShortened, type PinAccounts, type Saved, type Unsure, type WrittenDraft } from "@/lib/new-post";
import { PLATFORM_LABEL } from "@/lib/platform-filter";
import { channelIcon } from "@/lib/post-labels";
import { postedByHand, type ChannelSummary } from "@/lib/social-channels";
import { cn } from "@/lib/utils";
import { CHANNEL_SPEC, channelForTick, hashtagCount, hashtagLimitFor, POST_TICKS, type LibraryPhoto, type PostTick } from "@/shared";

type Pins = { asked: boolean; accounts: PinAccounts; retry: () => void };

/** Instagram's own rules, which no shorter text fixes: its hashtags, counted, and its pictures. */
function InstagramRules({ text }: { text: string }) {
  const n = hashtagCount(text);
  const { max } = hashtagLimitFor("INSTAGRAM_POST");
  return (
    <p className="text-xs font-normal text-muted-foreground">
      <span className={cn("tabular-nums", n > max && "text-destructive")}>{n} of {max} hashtags.</span> Instagram takes JPEG pictures only.
    </p>
  );
}

/** The boards for the pin, asked for once Pinterest is ticked here or goes with another channel: not each time New post opens on the Pinterest calendar. */
export const usePinBoards = (base: string, ticks: readonly PostTick[], start: readonly PostTick[], shown: boolean) => {
  const asked = shown && ticks.includes("pinterest") && (ticks.length > 1 || !start.includes("pinterest"));
  return { asked, ...usePinAccounts(base, asked) };
};

/** Which of these channels the brand posts by hand, and whether its X account has X Premium: as the server says (until it has, nothing is said). */
export function useByHand(base: string, ticks: readonly PostTick[]): { byHand: (t: PostTick) => boolean; premium: boolean } {
  const unsure = (t: PostTick) => !!CHANNEL_SPEC[channelForTick(t, 0)].handWhenUnconnected;
  const asks = ticks.some(unsure);
  const [read, setRead] = useState<ChannelSummary[] | null>(null);
  useEffect(() => {
    if (!asks) return;
    let live = true;
    request<{ channels: ChannelSummary[] }>(`${base}/content/summary`).then((r) => live && setRead(r.channels), () => {});
    return () => {
      live = false;
    };
  }, [asks, base]);
  return {
    byHand: (t) => {
      const channel = channelForTick(t, 0);
      return unsure(t) ? !!read && postedByHand(channel, read.find((c) => c.channel === channel)?.byHand) : postedByHand(channel);
    },
    premium: !!read?.some((c) => c.premium),
  };
}

/**
 * What one channel's post has: its text, a pin's title, link and board, and which pictures it keeps. `mode`: "alone", the
 * only channel of a new post, whose text is the post's; "tab", one of several, following the shared text until it is
 * changed here; "add", a channel added to a post that exists.
 */
export function ChannelFields({ base, tick: t, mode, id, draft, onDraft, photos, byHand, premium, pins, onBusy }: {
  base: string; tick: PostTick; mode: "alone" | "tab" | "add"; id: string; draft: WrittenDraft; onDraft: (d: WrittenDraft) => void; photos: readonly { key: string; url: string }[]; byHand: boolean; premium: boolean; pins: Pins; onBusy: (busy: boolean) => void;
}) {
  const own = draft.own[t];
  const text = textFor(draft, t);
  const name = t === "pinterest" ? "Description" : "Text";
  const label = PLATFORM_LABEL[t];
  const problem = mode === "tab" && text.trim() ? tickProblem(draft, t) : null;
  return (
    <>
      {byHand && (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm">
          <span className="font-medium">Published by hand.</span> We can&rsquo;t post to {label} for you: plan and approve it here, then post it on {label} yourself and record it on the post.
        </p>
      )}
      {t === "pinterest" && <PinFields id={`${id}-pin`} value={draft.pin} onChange={(pin) => onDraft({ ...draft, pin })} asked={pins.asked} accounts={pins.accounts} onRetry={pins.retry} />}
      <ChannelText
        base={base} channel={channelFor(draft, t)} id={id} label={mode === "tab" ? `${name} on ${label}` : name} value={text} onBusy={onBusy} premium={premium}
        // Outside a tab there is no shared text to part from: this is the text, until Shorten makes one of its own.
        onChange={(v) => onDraft(mode === "tab" || own?.text !== undefined ? editOwn(draft, t, v) : { ...draft, text: v })}
        onShortened={(v) => onDraft(takeShortened(draft, t, v))}
        onUndo={own?.before !== undefined ? () => onDraft(undoShortened(draft, t)) : undefined}
      >
        {t === "instagram" && <InstagramRules text={text} />}
        {mode === "tab" && (own?.text === undefined ? (
          <p className="text-xs font-normal text-muted-foreground">Follows the shared text. Type here to change it for {label} only.</p>
        ) : (
          <span className="flex flex-wrap items-center gap-2 text-xs font-normal text-muted-foreground">
            Its own text: changes to the shared text don&rsquo;t reach it.
            <Button type="button" size="sm" variant="outline" className="pointer-coarse:min-h-11"
              onClick={() => {
                onDraft(followShared(draft, t));
                // The button goes with the own text: focus stays on the field it changed.
                document.getElementById(id)?.focus();
              }}
            >
              Use the shared text
            </Button>
          </span>
        ))}
      </ChannelText>
      {(mode === "alone" ? own?.off : asksPictures(draft, t)) && (
        <div className="flex flex-col items-start gap-2">
          <PictureChoice tick={t} pictures={photos} keys={keysFor(draft, t)} onChange={(keys) => onDraft(keepPictures(draft, t, keys))} />
          {own?.off && (
            <Button type="button" size="sm" variant="ghost" className="pointer-coarse:min-h-11"
              onClick={() => {
                onDraft(keepPictures(draft, t));
                // The button goes, and the choice may too.
                document.getElementById(id)?.focus();
              }}
            >
              Use all the pictures
            </Button>
          )}
        </div>
      )}
      {problem && <p className="text-xs text-destructive">{problem}</p>}
    </>
  );
}

/**
 * New post's own words: the ticked channels, one text with its pictures, and, with two or more, a tab for what each
 * channel has of its own. With one channel there is only its text, as a post for that channel has always been written.
 * A saved channel is locked: only its post changes it now. One that may have been saved can't be unticked
 * until it was tried again (`stuck`): its post would be there unnoticed. `onBusy`: a text is being shortened, so nothing else may change.
 */
export function WrittenPostFields({ base, workspaceId, brandId, ticks, onTicks, draft, onDraft, photos, onPhotos, tab, onTab, saved, unsure, stuck, failed, pins, disabled, onBusy }: {
  base: string; workspaceId: string; brandId: string;
  ticks: readonly PostTick[]; onTicks: (ticks: PostTick[]) => void;
  draft: WrittenDraft; onDraft: (d: WrittenDraft) => void;
  /** The pictures with their signed links, in posting order (draft.photos holds their keys). */
  photos: readonly LibraryPhoto[]; onPhotos: (photos: LibraryPhoto[]) => void;
  tab: PostTick | null; onTab: (t: PostTick) => void;
  saved: Saved; unsure: Unsure; /** Unsure after another try too. */ stuck: readonly PostTick[]; failed: Partial<Record<PostTick, string>>;
  pins: Pins;
  disabled: boolean; onBusy: (busy: boolean) => void;
}) {
  const { byHand, premium } = useByHand(base, ticks);
  const several = ticks.length > 1;
  const only = several ? null : (ticks[0] ?? null);
  const current = several ? (ticks.find((t) => t === tab) ?? ticks[0]!) : only;
  const anySaved = ticks.some((t) => saved[t]);
  const toggle = (t: PostTick) => {
    if (ticks.includes(t)) return onTicks(ticks.filter((x) => x !== t));
    onTicks(POST_TICKS.filter((x) => x === t || ticks.includes(x)));
    onTab(t);
  };

  const fields = (t: PostTick) => (
    <ChannelFields
      key={t} base={base} tick={t} mode={several ? "tab" : "alone"} id={several ? `new-post-text-${t}` : "new-post-text"} draft={draft} onDraft={onDraft} photos={photos.map((p) => ({ key: p.key, url: p.smallUrl ?? p.url }))} byHand={byHand(t)} premium={premium} pins={pins} onBusy={onBusy}
    />
  );

  const savedPanel = (t: PostTick) => (
    <div className="flex flex-col gap-2 text-sm">
      <p>
        Saved. It is a post of its own now, waiting for approval.{" "}
        <Link href={calendarHref({}, saved[t]!.id)} target="_blank" className="font-medium underline underline-offset-4">Open it<span className="sr-only"> (in a new tab)</span></Link>
      </p>
      {saved[t]!.differs && <p className="text-warning-ink">This post was already there, so what you changed since may not be in it. Open it to check.</p>}
    </div>
  );

  // With several the pictures are shared and each channel's tab says what it can't take; alone, the channel's own rules hold.
  const pictures = (
    <MediaManager
      channel={only ? channelForTick(only, 0) : "FACEBOOK_POST"} most={only === "instagram" ? CHANNEL_SPEC.INSTAGRAM_CAROUSEL.media.max : undefined} quiet
      keys={photos.map((p) => p.key)} previews={Object.fromEntries(photos.map((p) => [p.key, p.smallUrl ?? p.url]))} workspaceId={workspaceId} brandId={brandId}
      note={ticks.includes("instagram") ? <p className="text-xs text-muted-foreground">1 to 10 pictures, in the order shown here. With 2 or more, Instagram gets a carousel.</p> : photos.length || only === "pinterest" ? null : <p className="text-xs text-muted-foreground">Optional. Pictures are posted in the order shown here.</p>}
      locked={disabled} onChange={(keys, op) => onPhotos(keys.map((key) => [...photos, ...((op.kind === "add" && op.photos) || [])].find((p) => p.key === key) ?? { key, url: "", title: "", kind: null }))}
    />
  );

  return (
    <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Post to</legend>
        <div className="flex flex-wrap gap-2">
          {POST_TICKS.map((t) => {
            const Icon = channelIcon(channelForTick(t, 0));
            return (
              // A saved channel can't be unticked here: its post is made, or may be.
              <fieldset key={t} disabled={!!saved[t] || (t in unsure && ticks.includes(t) && !stuck.includes(t))} className="contents">
                <ToggleChip checked={ticks.includes(t)} onChange={() => toggle(t)}>
                  <Icon aria-hidden className="size-4" />
                  {PLATFORM_LABEL[t]}
                </ToggleChip>
              </fieldset>
            );
          })}
        </div>
      </fieldset>
      {several || !only ? (
        <div className="flex flex-col gap-1.5 text-sm font-medium">
          <label htmlFor="new-post-shared">{several ? "Text for every channel" : "Text"}</label>
          <Textarea id="new-post-shared" value={draft.text} onChange={(e) => onDraft({ ...draft, text: e.target.value })} rows={6} />
          {anySaved && <p className="text-xs font-normal text-muted-foreground">Changes here no longer reach the saved posts.</p>}
        </div>
      ) : saved[only] ? savedPanel(only) : fields(only)}
      {pictures}
      {several && current && (
        <div className="flex flex-col gap-3">
          <PillTabs
            label="Each channel’s version" idPrefix="new-post" size="sm" current={current} onPick={onTab}
            tabs={ticks.map((t) => ({
              key: t,
              label: (
                <span className="inline-flex items-center gap-1">
                  {PLATFORM_LABEL[t]}
                  {saved[t] ? (
                    <><Check aria-hidden className="size-3.5" /><span className="sr-only">, saved</span></>
                  ) : t in unsure ? (
                    <><span aria-hidden className="size-1.5 rounded-full bg-destructive" /><span className="sr-only">, may have been saved</span></>
                  ) : failed[t] || (textFor(draft, t).trim() && tickProblem(draft, t)) ? (
                    <><span aria-hidden className="size-1.5 rounded-full bg-destructive" /><span className="sr-only">, needs a change</span></>
                  ) : null}
                </span>
              ),
            }))}
          />
          <div role="tabpanel" id={`new-post-panel-${current}`} aria-labelledby={`new-post-tab-${current}`} className="flex flex-col gap-4">
            {saved[current] ? savedPanel(current) : fields(current)}
            {failed[current] && <p className="text-sm text-destructive">{current in unsure ? "It may have been saved" : "Not saved"}: {failed[current]}</p>}
          </div>
        </div>
      )}
    </fieldset>
  );
}
