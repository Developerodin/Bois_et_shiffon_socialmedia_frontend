"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { ConversationDto, ConversationRow, FollowUpCounts, FollowUpFilter } from "@/shared";
import { crmApi } from "@/components/crm/api";
import { ChipCount, DetailLoading, FOLLOW_UPS, FOLLOW_UPS_INTRO } from "@/components/crm/crm-skeletons";
import { ownerName, useOwners } from "@/components/crm/customers/people";
import { ConversationView, conversationTitle } from "@/components/crm/follow-ups/conversation-view";
import { FOLLOW_UP_STATE_LABEL, followUpChips, stateTone } from "@/components/crm/follow-ups/labels";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListCard, ListDetail, ListRow, useListSelection } from "@/components/ui/list-detail";
import { LoadFailed } from "@/components/ui/load-failed";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { StatusBadge } from "@/components/ui/status-badge";
import { useLoadOnScroll } from "@/components/workspace/use-load-on-scroll";
import { autoLoadOn } from "@/lib/ideas-filter";
import { brandBase } from "@/lib/tasks-api";
import { zonedDayTime } from "@/lib/zoned-time";
import { cn } from "@/lib/utils";


/**
 * The Follow-ups tab of /crm (inbox.read): the queue by filter (100 a page, Load more) with counts on the chips, and
 * one conversation beside it. Counts are read once per visit and after a change made here; nothing polls.
 * `?c=<id>` (a follow-up task's link, a customer's conversation) opens that conversation.
 */
export function FollowUpsTab({ w, b, canManage, canDraft }: { w: string; b: string; canManage: boolean; canDraft: boolean }) {
  const times = useBrandTimes(brandBase(w, b));
  const [filter, setFilter] = useState<FollowUpFilter>("open");
  const [rows, setRows] = useState<ConversationRow[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState<"idle" | "busy" | "failed">("idle");
  const [counts, setCounts] = useState<FollowUpCounts | null | undefined>(); // undefined: still read
  const owners = useOwners(w, b);
  const { selected, open, ids } = useListSelection({ item: "conversation", list: "follow-ups-list", emptyHeadingId: "follow-ups-empty-h" });

  const loadCounts = useCallback(() => {
    crmApi.followUpCounts(w, b).then(
      (r) => setCounts(r.counts),
      () => setCounts(null), // the chips just go without numbers
    );
  }, [w, b]);
  const [nonce, setNonce] = useState(0);
  const load = useCallback(() => setNonce((n) => n + 1), []);
  // Which list load is current: a Load more answer for an earlier one (another chip, a reload) is dropped.
  const generation = useRef(0);
  useEffect(() => {
    // A slower answer for the chip before must not land under this one.
    let cancelled = false;
    generation.current += 1;
    setMore("idle");
    setFailed(false);
    setRows(null);
    crmApi.followUps(w, b, filter).then(
      (r) => !cancelled && (setRows(r.conversations), setNext(r.nextCursor)),
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [w, b, filter, nonce]);
  useEffect(loadCounts, [loadCounts]);
  // Nothing loads by itself while one is open, and a page then on its way is dropped (asked for again later): on a phone
  // it sits below the list, and new rows would push it off the screen.
  const itemOpen = useRef(false);
  itemOpen.current = !!selected;
  const loadMore = async (byItself = false) => {
    if (!next) return;
    setMore("busy");
    const asked = generation.current;
    try {
      const r = await crmApi.followUps(w, b, filter, next);
      if (generation.current !== asked) return;
      if (byItself && itemOpen.current) return setMore("idle");
      setRows((list) => [...(list ?? []), ...r.conversations.filter((c) => !(list ?? []).some((x) => x.id === c.id))]);
      setNext(r.nextCursor);
      setMore("idle");
    } catch {
      if (generation.current === asked) setMore("failed");
    }
  };
  const loadRef = useLoadOnScroll(!selected && rows !== null && autoLoadOn({ hasMore: !!next, more, loaded: rows.length }), () => loadMore(true));
  // A change keeps the row where it is (until the next load), so the list doesn't jump under the reader.
  const changed = (c: ConversationDto) => {
    setRows((list) => (list ?? []).map((x) => (x.id === c.id ? c : x)));
    loadCounts();
  };

  const urlId = useSearchParams().get("c");
  const handled = useRef<string | null>(null);
  const listed = rows !== null || failed;
  // A layout effect: no frame with the empty pane between the conversation's skeleton here and its own.
  useLayoutEffect(() => {
    if (!urlId || !listed || handled.current === urlId) return;
    handled.current = urlId;
    open(urlId, "always");
  }, [urlId, listed, open]);

  const chips = (
    <SegmentedRadios
      label="Show follow-ups"
      name="crm-follow-ups"
      size="sm"
      scrollable
      value={filter}
      onChange={setFilter}
      options={followUpChips(counts ?? null).map((c) => ({
        value: c.filter,
        label: <>{c.label}{c.count !== null ? <span className="ml-1.5 tabular-nums">{c.count.toLocaleString("en")}</span> : counts === undefined ? <ChipCount filter={c.filter} /> : null}</>,
      }))}
    />
  );
  const current = rows?.find((r) => r.id === selected) ?? null;

  let list: React.ReactNode;
  if (failed)
    list = (
      <li className="px-5 py-3">
        <LoadFailed what="the follow-ups" onRetry={load} />
      </li>
    );
  else if (rows)
    list = (
      <>
        {rows.map((r) => (
          <ListRow key={r.id} selected={r.id === selected} onSelect={() => open(r.id)} className="flex-col gap-1">
            <span className="flex w-full items-center justify-between gap-2">
              <span className="min-w-0 truncate font-medium">{r.customer?.displayName ?? conversationTitle(r)}</span>
              {/* The row has room for the brand's time only: the viewer's own is its tooltip. */}
              <time dateTime={r.lastMessageAt} title={times.yours(r.lastMessageAt) ?? undefined} className="shrink-0 text-xs text-muted-foreground">{zonedDayTime(r.lastMessageAt, times.zones.brand)}</time>
            </span>
            <span className="flex w-full flex-wrap items-center gap-1.5">
              <StatusBadge tone={stateTone(r.state)}>{FOLLOW_UP_STATE_LABEL[r.state]}</StatusBadge>
              {r.overdue ? <StatusBadge tone="bad">Overdue</StatusBadge> : null}
              {r.subject ? <span className="min-w-0 truncate text-xs text-muted-foreground">{r.subject}</span> : null}
            </span>
            <span className="w-full truncate text-xs text-muted-foreground">
              {[ownerName(owners, r.ownerId) ?? "No owner", r.nextAction ? `Next: ${r.nextAction}${r.nextActionDue ? `, due ${r.nextActionDue}` : ""}` : null].filter(Boolean).join(" · ")}
            </span>
          </ListRow>
        ))}
        {!rows.length ? (
          <li className="px-5 py-3 text-sm text-muted-foreground">
            Nothing here. Conversations are logged from a customer&rsquo;s page.
          </li>
        ) : null}
        {next ? (
          <li ref={loadRef} className="px-5 pt-2">
            <Button size="sm" variant="outline" disabled={more === "busy"} onClick={() => void loadMore()}>
              {more === "busy" ? "Loading…" : "Load more"}
            </Button>
            {more === "failed" ? (
              <span className="ml-2 text-sm text-destructive" role="alert">
                Couldn&rsquo;t load more. Try again.
              </span>
            ) : null}
          </li>
        ) : null}
      </>
    );

  return (
    <>
      <p className="max-w-prose text-sm text-muted-foreground">{FOLLOW_UPS_INTRO}</p>
      <ListDetail
        list={
          <ListCard {...FOLLOW_UPS.list} id={ids.list} top={chips} loading={listed ? undefined : FOLLOW_UPS.list.loading}>
            {list}
          </ListCard>
        }
        detail={
          selected ? (
            <ConversationView
              key={selected}
              sectionId={ids.item}
              w={w}
              b={b}
              id={selected}
              name={current ? (current.customer?.displayName ?? conversationTitle(current)) : null}
              owners={owners}
              canManage={canManage}
              canDraft={canDraft}
              onChanged={changed}
            />
          ) : urlId && !listed ? (
            <DetailLoading kind="conversation" />
          ) : null
        }
        placeholder={<EmptyState variant="card" {...FOLLOW_UPS.placeholder} />}
      />
    </>
  );
}
