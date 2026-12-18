"use client";

import { useEffect, useState } from "react";
import { request } from "@/components/settings/api";
import { selectClass } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Count } from "@/components/workspace/channel-text";
import { boardsProblem, type PinAccounts, type PinDraft } from "@/lib/new-post";
import { CAPTION_LIMITS } from "@/shared";

/** The brand's Pinterest accounts with their boards, read once when `on` turns true (the server asks Pinterest each time). */
export function usePinAccounts(base: string, on: boolean): { accounts: PinAccounts; retry: () => void } {
  const [accounts, setAccounts] = useState<PinAccounts>(undefined);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    setAccounts(undefined);
    request<{ accounts: NonNullable<PinAccounts> }>(`${base}/content/pinterest-boards`).then(
      (r) => live && setAccounts(r.accounts ?? null),
      () => live && setAccounts(null),
    );
    return () => {
      live = false;
    };
  }, [base, on, tries]);
  return { accounts, retry: () => setTries((n) => n + 1) };
}

/**
 * A pin's title, link and board. Without a link it leads to the brand's website, and without a board it waits for one when
 * it is scheduled: neither stops the post. `asked`: its boards were asked for.
 */
export function PinFields({ id, value, onChange, asked, accounts, onRetry }: { id: string; value: PinDraft; onChange: (pin: PinDraft) => void; asked: boolean; accounts: PinAccounts; onRetry: () => void }) {
  // A board already chosen stays in view, also when Pinterest is the only channel left.
  const shown = asked || !!value.board;
  const problem = shown ? boardsProblem(accounts) : null;
  const listed = (accounts ?? []).filter((a) => a.boards?.length);
  const unread = (accounts ?? []).filter((a) => !a.boards);
  const several = (accounts ?? []).length > 1;
  const options = (a: (typeof listed)[number]) => a.boards!.map((b) => <option key={b.id} value={b.id}>{b.name}</option>);
  const again = (
    <Button type="button" size="sm" variant="outline" className="pointer-coarse:min-h-11"
      onClick={() => {
        onRetry();
        // The button goes while they load.
        document.getElementById(`${id}-link`)?.focus();
      }}
    >
      Load again</Button>
  );
  return (
    <>
      <div className="flex flex-col gap-1.5 text-sm font-medium">
        <span className="flex justify-between">
          <label htmlFor={`${id}-title`}>Pin title</label>
          <Count n={value.title.trim().length} max={CAPTION_LIMITS.pinTitleMax} id={`${id}-title-count`} />
        </span>
        <Input id={`${id}-title`} value={value.title} onChange={(e) => onChange({ ...value, title: e.target.value })} aria-describedby={`${id}-title-count`} className="h-11" />
      </div>
      <div className="flex flex-col gap-1.5 text-sm font-medium">
        <label htmlFor={`${id}-link`}>
          Link <span className="font-normal text-muted-foreground">(where the pin leads)</span>
        </label>
        <Input id={`${id}-link`} type="url" inputMode="url" placeholder="https://" value={value.link} onChange={(e) => onChange({ ...value, link: e.target.value })} className="h-11" aria-describedby={`${id}-link-help`} />
        <p id={`${id}-link-help`} className="text-xs font-normal text-muted-foreground">Leave empty to lead to the brand&rsquo;s website.{shown ? "" : " The board is planned on the post or chosen when it’s scheduled."}</p>
      </div>
      {shown && (problem ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p role="status">{problem} {value.board ? `The pin keeps its board, ${value.board.name}.` : accounts === undefined ? "" : "Choose the board when scheduling."}</p>
          {(accounts === null || unread.length > 0) && again}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5 text-sm font-medium">
          <label htmlFor={`${id}-board`}>Board <span className="font-normal text-muted-foreground">(optional)</span></label>
          <select id={`${id}-board`} value={value.board?.id ?? ""} className={selectClass}
            onChange={(e) => {
              const board = listed.flatMap((a) => a.boards!).find((b) => b.id === e.target.value);
              onChange({ ...value, board: board ? { id: board.id, name: board.name } : null });
            }}
          >
            <option value="">Choose the board when scheduling</option>
            {several ? listed.map((a) => <optgroup key={a.id} label={a.name}>{options(a)}</optgroup>) : listed.map(options)}
          </select>
          {unread.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-normal text-muted-foreground">Couldn&rsquo;t load the boards of {unread.map((a) => a.name).join(", ")}.</p>
              {again}
            </div>
          )}
        </div>
      ))}
    </>
  );
}
