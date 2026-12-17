"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, errorMessage, request } from "@/components/settings/api";
import type { PreviewResponse, StoredDraft } from "@/components/workspace/post-preview/types";
import { keptValue, readKept, type Kept } from "@/lib/calendar-preview";

/**
 * What a media load error does: the first one in a view fetches the same version again (its keys newly signed: an
 * expired link is the usual cause); any after that shows the placeholder.
 */
export const mediaFailure = (resignedAlready: boolean): "resign" | "placeholder" => (resignedAlready ? "placeholder" : "resign");

export type PreviewLoad = { state: "loading" } | { state: "failed"; message?: string } | { state: "missing" } | { state: "draftGone" } | { state: "ok"; data: PreviewResponse };
const LOADING: PreviewLoad = { state: "loading" };
const isOk = (l: PreviewLoad) => l.state === "ok";

/** The version the newest scheduled, going-out or published attempt carries, when it isn't the one read; else null. */
export function attemptVersion(d: PreviewResponse): number | null {
  const carried = d.attempts?.find((a) => a.version !== null)?.version ?? null;
  return carried !== null && d.version && carried !== d.version.version ? carried : null;
}

/** Reads a preview; what goes wrong is an answer too. */
async function answered(read: () => Promise<PreviewLoad>): Promise<PreviewLoad> {
  try {
    return await read();
  } catch (e) {
    return e instanceof ApiError && e.status === 404 ? { state: "missing" } : { state: "failed", message: errorMessage(e) };
  }
}

const urlOf = (base: string, postId: string) => `${base}/content/${encodeURIComponent(postId)}/preview`;

/** A saved version's preview: `version`, else the latest or (`followAttempt`) the one an attempt carries. */
const readSaved = (base: string, postId: string, version: string | null, followAttempt: boolean) =>
  answered(async () => {
    const url = urlOf(base, postId);
    const read = (v: string | number | null) => request<PreviewResponse>(v ? `${url}?v=${encodeURIComponent(v)}` : url);
    const data = await read(version);
    const carried = followAttempt && !version ? attemptVersion(data) : null;
    return { state: "ok", data: carried ? await read(carried) : data };
  });

/**
 * One post's preview (GET .../content/:id/preview), or an unsaved draft's (POST), with its media errors handled: a first
 * failure fetches the same version again for fresh signed links, a later one leaves a placeholder (`failed`). An answer
 * for a post or version no longer asked for is dropped.
 *
 * `postId` null: nothing is read. `unsaved` (stable): the draft to preview instead of a saved version; null when it is
 * gone. `followAttempt`: read the version a scheduled or published attempt carries when that isn't the latest (a second
 * read). `revision`: changes when the post did; the preview is read again, the old one staying up meanwhile. `delayMs`:
 * wait this long on the same post before reading, so paging quickly reads only the post one stops at. An unsaved draft
 * is read at once the first time, then `delayMs` after its last change; what couldn't be shown stays a placeholder
 * through those reads (else each pause in typing would try it again) until `retry`.
 *
 * The calendar's Preview only: `kept` holds what was read, by post and `revision`, so going back to a post shows it at
 * once, and `next` is read into it `delayMs` after this post's own preview is in.
 */
export function usePostPreview({ base, postId, version = null, unsaved, followAttempt = false, revision = "", delayMs = 0, kept, next }: {
  base: string;
  postId: string | null;
  version?: string | null;
  unsaved?: () => StoredDraft | null;
  followAttempt?: boolean;
  revision?: string;
  delayMs?: number;
  kept?: Kept<PreviewLoad>;
  next?: { postId: string; revision: string } | null;
}) {
  const [tries, setTries] = useState(0);
  // Media that failed even after the one fetch again (`resigned`: it was made for this view).
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const resigned = useRef(false);
  const [nonce, setNonce] = useState(0);
  // Which read is the current one: an answer to an older one is dropped.
  const run = useRef<object | null>(null);
  const started = useRef<unknown>(null);

  const fetchView = useCallback(async (): Promise<PreviewLoad> => {
    if (!postId) return LOADING;
    if (!unsaved) return readSaved(base, postId, version, followAttempt);
    return answered(async () => {
      const draft = unsaved();
      if (!draft) return { state: "draftGone" };
      return { state: "ok", data: await request<PreviewResponse>(urlOf(base, postId), { method: "POST", body: JSON.stringify({ channel: draft.channel, body: draft.body }) }) };
    });
  }, [base, postId, version, unsaved, followAttempt]);
  const key = kept && postId ? `${urlOf(base, postId)}|${revision}` : null;
  const readView = useCallback(() => (kept && key ? readKept(kept, key, Date.now(), fetchView, isOk) : fetchView()), [kept, key, fetchView]);

  // Held with what it was read for, so another post never shows the last one's preview, not even for one render.
  const [held, setHeld] = useState<{ of: typeof fetchView; load: PreviewLoad }>({ of: fetchView, load: LOADING });
  const load = held.of === fetchView ? held.load : ((kept && key && keptValue(kept, key, Date.now())) || LOADING);

  useEffect(() => {
    const mine = {};
    run.current = mine;
    const wait = unsaved && started.current !== fetchView ? 0 : delayMs;
    started.current = fetchView;
    const show = (r: PreviewLoad) => {
      if (run.current !== mine) return;
      if (!unsaved) setFailed(new Set());
      resigned.current = false;
      setHeld({ of: fetchView, load: r });
    };
    const ready = kept && key ? keptValue(kept, key, Date.now()) : null;
    if (ready) {
      show(ready);
      return () => void (run.current = null);
    }
    setHeld((h) => (h.of === fetchView && h.load.state === "ok" ? h : { of: fetchView, load: LOADING }));
    const read = () => void readView().then(show);
    const timer = wait ? setTimeout(read, wait) : void read();
    return () => {
      run.current = null;
      clearTimeout(timer);
    };
  }, [fetchView, readView, kept, key, unsaved, tries, revision, delayMs]);

  const nextId = next?.postId;
  const nextKey = next ? `${urlOf(base, next.postId)}|${next.revision}` : null;
  const settled = !postId || load.state === "ok";
  useEffect(() => {
    if (!kept || !nextId || !nextKey || !settled) return;
    const timer = setTimeout(() => void readKept(kept, nextKey, Date.now(), () => readSaved(base, nextId, null, followAttempt), isOk), delayMs);
    return () => clearTimeout(timer);
  }, [kept, base, nextId, nextKey, settled, followAttempt, delayMs]);

  const onFailed = useCallback((media: string) => {
    if (mediaFailure(resigned.current) === "resign") {
      resigned.current = true;
      const mine = run.current;
      // The same version again: the same keys, newly signed. Its links replace the old ones in place.
      if (key) kept?.delete(key);
      void readView().then((r) => {
        if (run.current !== mine) return;
        if (r.state !== "ok") return setFailed((f) => new Set(f).add(media));
        setHeld({ of: fetchView, load: r });
        setNonce((n) => n + 1);
      });
      return;
    }
    setFailed((f) => (f.has(media) ? f : new Set(f).add(media)));
  }, [fetchView, readView, kept, key]);

  const retry = useCallback(() => {
    setFailed(new Set());
    setTries((n) => n + 1);
  }, []);
  return { load, failed, onFailed, nonce, retry };
}
