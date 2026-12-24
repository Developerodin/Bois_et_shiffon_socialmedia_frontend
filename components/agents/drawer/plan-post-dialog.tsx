"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { guardedNavigate, useUnsavedGuard } from "@/components/context/unsaved";
import { ApiError, errorMessage, request } from "@/components/settings/api";
import { rememberFocus } from "@/components/settings/return-focus";
import { ListSkeleton, selectClass, useLoad } from "@/components/settings/shared";
import { useFeatureOn } from "@/components/shell/features";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LoadFailed } from "@/components/ui/load-failed";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { toast } from "@/components/ui/toast";
import type { ContentItem } from "@/components/workspace/content-panels";
import { dateText, DateTimeField, wallProblem } from "@/components/workspace/post-date-field";
import { fetchShared, JOB_INTERVALS, refetchShared, useJob } from "@/components/workspace/use-job";
import { FIX_CHOICES, handMade, IDEA_MOVED, madeAsAsked, needsPage, planRequest, REFUSAL_TEXT, rowPast, rowsChanged, showIn, startRows, typeWall, withAccounts, type PlanRow } from "@/lib/idea-plan";
import { CHANNEL_LABEL, channelIcon, STATUS_LABEL } from "@/lib/post-labels";
import { postedByHand } from "@/lib/social-channels";
import { newRequestId } from "@/lib/workflow";
import { browserZone, canonicalZone, usableZone, wallIn, zoneDay } from "@/lib/zoned-time";
import { CHANNEL_SPEC, IDEA_PLAN_REFUSALS, zoneCity, type IdeaPlanned, type IdeaPlanRefusal, type IdeaPlanStart, type IdeaPost, type SpecChannel } from "@/shared";

const noAccount = (channel: string) => (channel === "LINKEDIN_POST" ? "Choose the LinkedIn Page to post from." : `Choose the ${channelName(channel)} account to post from.`);
const channelName = (c: string) => CHANNEL_LABEL[c] ?? c;
const pickPosts = (d: { items: ContentItem[] }) => d.items;
const refusalOf = (e: unknown): IdeaPlanRefusal | null =>
  e instanceof ApiError && (IDEA_PLAN_REFUSALS as readonly string[]).includes(e.code ?? "") ? (e.code as IdeaPlanRefusal) : null;

type Opening = { id: string; done?: () => void; restore: ReturnType<typeof rememberFocus> };

/**
 * "Plan post" for a list of ideas: `plan(id)` opens the window for one (undefined when this person can't plan or the flag
 * `scout-ideas` is off, so the list shows no button), `dialog` goes anywhere in the list's tree.
 * `onPlanned` takes the idea out of the list; `onMoved` reads the list again when the server says the idea changed.
 * `focusId`: what takes focus when the planned idea was the last row. `day`: a calendar day the dates start on; `channel`: the calendar's channel filter, ticked.
 */
export function usePlanPost({ base, perms, onOpenPost, onPlanned, onMoved, focusId, day, channel }: { day?: string; channel?: string; base: string; perms: readonly string[]; onOpenPost: (id: string) => void; onPlanned: (id: string) => void; onMoved: () => unknown; focusId: string }): { plan: ((id: string, done?: () => void) => void) | undefined; dialog: ReactNode } {
  const on = useFeatureOn("scout-ideas") && perms.includes("content.create");
  const [opening, setOpening] = useState<Opening | null>(null);
  const plan = useCallback((id: string, done?: () => void) => setOpening({ id, done, restore: rememberFocus(focusId) }), [focusId]);
  const dialog = opening && (
    <PlanPostDialog
      key={opening.id}
      base={base}
      ideaId={opening.id}
      day={day}
      channel={channel}
      onClose={() => {
        setOpening(null);
        opening.restore();
      }}
      onOpenPost={(id) => {
        setOpening(null);
        onOpenPost(id);
      }}
      onMoved={onMoved}
      onPlanned={() => {
        // Before the row goes: focus moves to the next idea's button (review mode moves on by itself).
        if (opening.done) opening.restore();
        else opening.restore({ removed: focusId });
        setOpening(null);
        onPlanned(opening.id);
        opening.done?.();
      }}
    />
  );
  return { plan: on ? plan : undefined, dialog };
}

/**
 * One idea onto the calendar by hand (contract: shared/idea-plan.ts): tick channels, choose the account and an exact date
 * and time for each, look at what will be made, then "Add to calendar". No AI, no credits.
 * Failure modes: one requestId per window, kept until it succeeds, so a double click or a retry after a lost answer makes
 * one set of posts; each refusal is said in plain words, back at the choices when they caused it; closing with changed
 * choices asks first. Not handled: another post taking the same day meanwhile (only a warning, as on the calendar).
 */
export function PlanPostDialog({ base, ideaId, day, channel, onClose, onOpenPost, onMoved, onPlanned }: { base: string; ideaId: string; /** A calendar day the dates start on, instead of each channel's next free one. */ day?: string; /** The calendar's channel filter: what Scout suggests on it starts ticked. */ channel?: string; onClose: () => void; onOpenPost: (id: string) => void; onMoved: () => unknown; onPlanned: () => void }) {
  const url = `${base}/opportunities/${encodeURIComponent(ideaId)}/plan`;
  const { state, reload } = useLoad(useCallback(() => request<IdeaPlanStart>(url), [url]));
  const start = state.kind === "ready" ? state.data : null;
  const [requestId] = useState(newRequestId);
  const [rows, setRows] = useState<PlanRow[] | null>(null);
  const [first, setFirst] = useState<PlanRow[]>([]);
  const [seen, setSeen] = useState<IdeaPlanStart | null>(null);
  const [mine, setMine] = useState(false);
  const [look, setLook] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [already, setAlready] = useState<readonly IdeaPost[] | null>(null);

  const viewer = browserZone();
  const brand = (start && usableZone(start.timeZone)) || "UTC";
  const zone = mine ? viewer : brand;
  if (start && start !== seen) {
    setSeen(start);
    if (rows) setRows(withAccounts(rows, start));
    else {
      const r = startRows(start, zone, day, channel);
      setRows(r);
      setFirst(r);
    }
  }
  const posts = already ?? start?.posts ?? [];
  const planned = posts.length > 0;
  useUnsavedGuard(!!rows && !planned && rowsChanged(rows, first), { bar: false });
  const close = () => !busy && guardedNavigate(onClose);

  // The calendar's own list, for "another post is there that day"; nothing is said while it can't be read.
  const calendar = useJob(`${base}/content`, { pick: pickPosts as (d: never) => ContentItem[], intervals: JOB_INTERVALS.agentWatch }).data;
  const busyDays = useMemo(
    () => new Set((calendar ?? []).flatMap((p) => (p.scheduledFor && p.status !== "CANCELLED" && p.status !== "REJECTED" ? [`${p.channel}|${zoneDay(new Date(p.scheduledFor), brand)}`] : []))),
    [calendar, brand],
  );

  // A step's heading takes focus when the step changes, so a screen reader hears where it is.
  const headRef = useRef<HTMLHeadingElement>(null);
  const step = planned ? "planned" : look ? "look" : "choose";
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current !== step) headRef.current?.focus();
    shownStep.current = step;
  }, [step]);
  const problemId = useId();

  const rowProblem = (r: PlanRow, now = Date.now()): string | null =>
    !r.at ? ((r.wall && wallProblem(r.wall, zone)) || "Choose a date and time.") : rowPast(r, now) ? "This time has passed. Pick a later one." : null;
  const on = rows?.filter((r) => r.on) ?? [];
  const unnamed = on.find((r) => needsPage(r, start));
  const problem = !on.length ? "Choose at least one channel." : unnamed ? noAccount(unnamed.channel) : on.some((r) => rowProblem(r)) ? "Fix the dates marked above first." : null;
  const edit = (channel: string, change: (r: PlanRow) => PlanRow) => {
    setError(null);
    setRows((rs) => rs && rs.map((r) => (r.channel === channel ? change(r) : r)));
  };
  const accountsOf = (channel: string) => start?.channels.find((c) => c.channel === channel)?.accounts ?? [];
  const byHand = (channel: string) => postedByHand(channel, start?.channels.find((c) => c.channel === channel)?.byHand);
  // Not by hand and no working account: LinkedIn or X then has one that needs reconnecting (without any it is by hand).
  const broken = (channel: string) => !byHand(channel) && !!CHANNEL_SPEC[channel as SpecChannel]?.handWhenUnconnected;
  const accountText = (r: PlanRow) =>
    accountsOf(r.channel).find((a) => a.connectionId === r.connectionId)?.name ?? (byHand(r.channel) ? "You post it by hand" : broken(r.channel) ? "Needs reconnecting" : "No account connected");

  async function send() {
    if (sending.current || !rows) return;
    // Its Page can go while the person looks (the accounts were read again).
    if (unnamed) {
      setLook(false);
      return setError(noAccount(unnamed.channel));
    }
    // A time can pass while the person looks.
    if (on.some((r) => rowProblem(r))) {
      setLook(false);
      return setError(REFUSAL_TEXT.past_date);
    }
    sending.current = true;
    setBusy(true);
    setError(null);
    const body = planRequest(requestId, rows);
    try {
      const { posts: made } = await request<IdeaPlanned>(url, { method: "POST", body: JSON.stringify(body) });
      void fetchShared(`${base}/content`, true).catch(() => undefined);
      refetchShared(`${base}/content?`);
      const same = madeAsAsked(body.posts, made);
      toast({
        tone: same ? "success" : "warning",
        title: !same ? "Your first try had already worked" : made.length === 1 ? "Added to the calendar" : `Added ${made.length} posts to the calendar`,
        detail: same ? start?.idea.title : "The posts have the channels and dates you chose then. Open one to check it.",
        ...(made[0] ? { action: { label: made.length === 1 ? "Open post" : "Open first post", onAction: () => onOpenPost(made[0]!.id) } } : {}),
      });
      onPlanned();
    } catch (e) {
      sending.current = false;
      setBusy(false);
      const code = refusalOf(e);
      if (code === "already_planned") setAlready(((e as ApiError).data as { posts?: IdeaPost[] } | undefined)?.posts ?? []);
      if (code && FIX_CHOICES.includes(code)) setLook(false);
      // The accounts as they are now; the other choices stay.
      const gone = e instanceof ApiError && e.status === 404;
      // No clear answer (a lost connection, a server error): the first try may have worked. Read the idea's posts, so the
      // window shows them instead of letting changed choices be sent as a retry of it.
      if (code === "bad_account" || (!code && !gone)) reload();
      if (gone || (code && IDEA_MOVED.includes(code))) void onMoved();
      setError(code ? REFUSAL_TEXT[code] : gone ? "This idea is no longer there." : errorMessage(e, "Couldn't add it to the calendar. Try again: nothing is made twice."));
    }
  }

  const title = start?.idea.title;
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Plan post</DialogTitle>
          <DialogDescription className="break-words">{title ? <>From the idea &ldquo;{title}&rdquo;</> : "Put this idea on the calendar."}</DialogDescription>
        </DialogHeader>

        {state.kind === "loading" && <ListSkeleton label="Loading the channels" rows={3} />}
        {state.kind !== "loading" && !start && <LoadFailed what="the channels for this idea" onRetry={reload} />}

        {planned ? (
          <section aria-labelledby="plan-there-h" className="flex flex-col gap-3">
            <h3 id="plan-there-h" ref={headRef} tabIndex={-1} className="text-sm font-semibold outline-none">This idea is already on the calendar</h3>
            <p className="text-sm text-muted-foreground">Open a post to change its date. To plan the idea again, delete its posts first.</p>
            <ul className="divide-y divide-border rounded-card border border-card-line bg-card">
              {posts.map((p) => (
                <li key={p.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="block break-words">{p.title}</span>
                    <span className="block text-xs text-muted-foreground">{[channelName(p.channel), dateText(p.scheduledFor, brand, viewer), STATUS_LABEL[p.status] ?? p.status].join(" · ")}</span>
                  </span>
                  <Button size="sm" variant="outline" aria-label={`Open post: ${p.title}, ${channelName(p.channel)}`} onClick={() => onOpenPost(p.id)}>Open post</Button>
                </li>
              ))}
            </ul>
          </section>
        ) : already ? (
          <p role="alert" className="text-sm">{REFUSAL_TEXT.already_planned}</p>
        ) : rows && start && !look ? (
          <section aria-labelledby="plan-choose-h" className="flex flex-col gap-3">
            <h3 id="plan-choose-h" ref={headRef} tabIndex={-1} className="text-sm font-semibold outline-none">Where and when</h3>
            {canonicalZone(brand) !== canonicalZone(viewer) && (
              <SegmentedRadios
                label="Show times in"
                name="plan-zone"
                size="sm"
                value={mine ? "mine" : "brand"}
                onChange={(v) => {
                  setMine(v === "mine");
                  setRows(showIn(rows, v === "mine" ? viewer : brand));
                }}
                options={[{ value: "brand", label: `${zoneCity(canonicalZone(brand))} (business)` }, { value: "mine", label: `${zoneCity(canonicalZone(viewer))} (you)` }]}
              />
            )}
            <ul aria-label="Channels" className="flex flex-col gap-2">
              {rows.map((r) => {
                const suggested = start.channels.find((x) => x.channel === r.channel)?.suggested;
                const accounts = accountsOf(r.channel);
                const Mark = channelIcon(r.channel);
                const bad = r.on ? rowProblem(r) : null;
                const clash = r.at && busyDays.has(`${r.channel}|${zoneDay(new Date(r.at), brand)}`);
                return (
                  <li key={r.channel} className="flex flex-col gap-3 rounded-card border border-card-line bg-card px-4 py-3">
                    <label className="flex cursor-pointer items-center gap-3 text-sm pointer-coarse:min-h-11">
                      <input type="checkbox" checked={r.on} onChange={(e) => edit(r.channel, (x) => ({ ...x, on: e.target.checked }))} className="size-4 shrink-0 accent-primary" />
                      <span aria-hidden className="shrink-0"><Mark className="size-4" /></span>
                      <span className="min-w-0">
                        <span className="block font-medium">{channelName(r.channel)}</span>
                        <span className="block break-words text-xs text-muted-foreground">
                          {[suggested ? "Scout suggests it" : null, accounts.length > 1 ? `${accounts.length} accounts` : needsPage(r, start) ? "1 account" : accountText(r)].filter(Boolean).join(" · ")}
                        </span>
                        {handMade(r.channel) && <span className="block text-xs text-muted-foreground">The agents don&rsquo;t make reels: you add the video yourself.</span>}
                      </span>
                    </label>
                    {r.on && (
                      <>
                        {(accounts.length > 1 || needsPage(r, start)) && (
                          <label className="flex flex-col gap-1.5 text-sm font-medium">
                            Account
                            <select aria-label={`Account for ${channelName(r.channel)}`} value={r.connectionId ?? ""} onChange={(e) => edit(r.channel, (x) => ({ ...x, connectionId: e.target.value }))} className={selectClass}>
                              {!r.connectionId && <option value="" disabled>{r.channel === "LINKEDIN_POST" ? "Choose a Page" : "Choose an account"}</option>}
                              {accounts.map((a) => <option key={a.connectionId} value={a.connectionId}>{a.name}</option>)}
                            </select>
                          </label>
                        )}
                        {!accounts.length && !byHand(r.channel) && <p className="text-xs text-warning-ink">The post is kept on the calendar. {broken(r.channel) ? "Reconnect the" : "Connect an"} account before it can go out.</p>}
                        <DateTimeField
                          label={`${channelName(r.channel)}: date and time`}
                          value={r.wall}
                          min={wallIn(new Date(), zone)}
                          onChange={(wall) => edit(r.channel, (x) => typeWall(x, wall, zone))}
                          zone={zone}
                          viewer={viewer}
                          warnings={clash ? [`Another post for ${channelName(r.channel)} is already on this day.`] : []}
                        />
                        {bad && <p role="status" className="text-xs text-destructive">{bad}</p>}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
            {problem && <p id={problemId} className="text-xs text-muted-foreground">{problem}</p>}
          </section>
        ) : rows && start ? (
          <section aria-labelledby="plan-look-h" className="flex flex-col gap-3">
            <h3 id="plan-look-h" ref={headRef} tabIndex={-1} className="text-sm font-semibold outline-none">{on.length === 1 ? "This post goes on the calendar" : `These ${on.length} posts go on the calendar`}</h3>
            <ul className="divide-y divide-border rounded-card border border-card-line bg-card">
              {on.map((r) => {
                const Mark = channelIcon(r.channel);
                return (
                  <li key={r.channel} className="flex items-start gap-3 px-4 py-3 text-sm">
                    <span aria-hidden className="mt-0.5 shrink-0"><Mark className="size-4" /></span>
                    <span className="min-w-0">
                      <span className="block break-words font-medium">{title}</span>
                      <span className="block break-words text-xs text-muted-foreground">{channelName(r.channel)} · {accountText(r)}</span>
                      <span className="block text-xs">{dateText(r.at, brand, viewer)}</span>
                      <span className="block text-xs text-muted-foreground">{handMade(r.channel) ? "You add the video yourself." : "The Brief writer and the Creator write it next."}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="text-sm text-muted-foreground">Nothing goes out without your approval.</p>
          </section>
        ) : null}

        {error && !already && !planned && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          {look && !planned && !already ? (
            <>
              <Button type="button" variant="outline" disabled={busy} onClick={() => (setError(null), setLook(false))}>Back</Button>
              <Button type="button" disabled={busy} onClick={() => void send()}>
                {busy && <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" />}
                {busy ? "Adding…" : "Add to calendar"}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={close}>{planned || already ? "Close" : "Cancel"}</Button>
              {rows && !planned && !already && (
                <Button type="button" disabled={!!problem} aria-describedby={problem ? problemId : undefined} onClick={() => (setError(null), setLook(true))}>Next</Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
