"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, errorMessage, request } from "@/components/settings/api";
import type { PreviewResponse, StoredDraft } from "@/components/workspace/post-preview/types";

/**
 * What a media load error does: the first one in a view fetches the same version again (its keys newly signed: an
 * expired link is the usual cause); any after that shows the placeholder.
 */
export const mediaFailure = (resignedAlready: boolean): "resign" | "placeholder" => (resignedAlready ? "placeholder" : "resign");

export type PreviewLoad = { state: "loading" } | { state: "failed"; message?: string } | { state: "missing" } | { state: "draftGone" } | { state: "ok"; data: PreviewResponse };
const LOADING: PreviewLoad = { state: "loading" };

/** The version the newest scheduled, going-out or published attempt carries, when it isn't the one read; else null. */
export function attemptVersion(d: PreviewResponse): number | null {
  const carried = d.attempts?.find((a) => a.version !== null)?.version ?? null;
  return carried !== null && d.version && carried !== d.version.version ? carried : null;
}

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
 */
export function usePostPreview({ base, postId, version = null, unsaved, followAttempt = false, revision = "", delayMs = 0 }: {
  base: string;
  postId: string | null;
  version?: string | null;
  unsaved?: () => StoredDraft | null;
  followAttempt?: boolean;
  revision?: string;
  delayMs?: number;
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
    const url = `${base}/content/${encodeURIComponent(postId)}/preview`;
    const read = (v: string | number | null) => request<PreviewResponse>(v ? `${url}?v=${encodeURIComponent(v)}` : url);
    try {
      if (unsaved) {
        const draft = unsaved();
        if (!draft) return { state: "draftGone" };
        return { state: "ok", data: await request<PreviewResponse>(url, { method: "POST", body: JSON.stringify({ channel: draft.channel, body: draft.body }) }) };
      }
      const data = await read(version);
      const carried = followAttempt && !version ? attemptVersion(data) : null;
      return { state: "ok", data: carried ? await read(carried) : data };
    } catch (e) {
      return e instanceof ApiError && e.status === 404 ? { state: "missing" } : { state: "failed", message: errorMessage(e) };
    }
  }, [base, postId, version, unsaved, followAttempt]);

  // Held with what it was read for, so another post never shows the last one's preview, not even for one render.
  const [held, setHeld] = useState<{ of: typeof fetchView; load: PreviewLoad }>({ of: fetchView, load: LOADING });
  const load = held.of === fetchView ? held.load : LOADING;

  useEffect(() => {
    const mine = {};
    run.current = mine;
    const wait = unsaved && started.current !== fetchView ? 0 : delayMs;
    started.current = fetchView;
    setHeld((h) => (h.of === fetchView && h.load.state === "ok" ? h : { of: fetchView, load: LOADING }));
    const read = () =>
      void fetchView().then((r) => {
        if (run.current !== mine) return;
        if (!unsaved) setFailed(new Set());
        resigned.current = false;
        setHeld({ of: fetchView, load: r });
      });
    const timer = wait ? setTimeout(read, wait) : void read();
    return () => {
      run.current = null;
      clearTimeout(timer);
    };
  }, [fetchView, unsaved, tries, revision, delayMs]);

  const onFailed = useCallback((key: string) => {
    if (mediaFailure(resigned.current) === "resign") {
      resigned.current = true;
      const mine = run.current;
      // The same version again: the same keys, newly signed. Its links replace the old ones in place.
      void fetchView().then((r) => {
        if (run.current !== mine) return;
        if (r.state !== "ok") return setFailed((f) => new Set(f).add(key));
        setHeld({ of: fetchView, load: r });
        setNonce((n) => n + 1);
      });
      return;
    }
    setFailed((f) => (f.has(key) ? f : new Set(f).add(key)));
  }, [fetchView]);

  const retry = useCallback(() => {
    setFailed(new Set());
    setTries((n) => n + 1);
  }, []);
  return { load, failed, onFailed, nonce, retry };
}
