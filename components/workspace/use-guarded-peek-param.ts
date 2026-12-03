"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { guardedNavigate, okToDiscard } from "@/components/context/unsaved";
import { writeRecent } from "@/lib/recent";
import { agreedToDrop, navigate, parseViewParts, viewToSearch, type View } from "@/lib/workspace-view";

/** The URL params a page's own peek opens on, and the view kind each names. */
const KIND = { task: "task", post: "content" } as const;

/**
 * A page's side peek kept in its URL (?task= on the task pages, ?post= on /calendar). It follows the URL (Back and
 * Forward included), drops a malformed link with a replace so Back doesn't return to it, and asks about unsaved edits
 * before another item replaces the open one or it closes: staying puts the last accepted URL back. A brand or workspace
 * switch the person already agreed to (agreedToDrop) doesn't ask again. Other params, such as filters, change without
 * asking, since only the item's id is compared. `recordLoaded` writes the item to Recent once per opening, once its view
 * has loaded it, so a 404 or a mistyped link isn't history.
 */
export function useGuardedPeekParam(param: keyof typeof KIND, recentKey: string | null) {
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const [shownId, setShownId] = useState<string | null>(null);
  // The open item as the URL effect last accepted it, and that URL (put back when the person stays on unsaved edits).
  const shownRef = useRef<string | null>(null);
  const accepted = useRef<string | null>(null);
  // Recent records an item once per opening, not on every reload of its view.
  const recorded = useRef<string | null>(null);
  const kind = KIND[param];
  // True while the URL change being handled came from browser Back/Forward: putting the accepted URL back then pushes,
  // since replacing would overwrite the entry they went back to (and a second Back would leave the page). A move that
  // only changes the #hash runs no URL effect, so it must not set this for a later change.
  const popped = useRef(false);
  useEffect(() => {
    const moved = (url: string) => {
      const to = new URL(url, window.location.href);
      return to.pathname + to.search !== accepted.current;
    };
    // The Navigation API's traverse fires before the URL changes; on this page the URL effect below can run before
    // popstate is delivered, so popstate alone comes too late. popstate stays for browsers without the API (after the
    // effect has run it finds the accepted URL in place and sets nothing).
    type Nav = EventTarget & { addEventListener(t: "navigate", f: (e: { navigationType: string; destination: { url: string } }) => void): void };
    const nav = (window as unknown as { navigation?: Nav }).navigation;
    const onNavigate = (e: { navigationType: string; destination: { url: string } }) => {
      if (e.navigationType === "traverse" && moved(e.destination.url)) popped.current = true;
    };
    const onPop = () => {
      if (moved(window.location.href)) popped.current = true;
    };
    nav?.addEventListener("navigate", onNavigate);
    window.addEventListener("popstate", onPop);
    return () => {
      nav?.removeEventListener("navigate", onNavigate as unknown as EventListener);
      window.removeEventListener("popstate", onPop);
    };
  }, []);

  const hrefFor = useCallback(
    (id: string | null) => {
      const v: View = id ? ({ kind, id } as View) : { kind: "home" };
      const s = viewToSearch(v, window.location.search, pathname);
      return s.startsWith("?") ? `${pathname}${s}` : s;
    },
    [pathname, kind],
  );

  useEffect(() => {
    const raw = new URLSearchParams(query).get(param);
    const v = raw === null ? null : parseViewParts(param, raw);
    const next = v?.kind === kind && "id" in v ? v.id : null;
    if (raw !== null && !next) return void navigate(router, hrefFor(null), pathname, "replace");
    const agreed = agreedToDrop(window.location.search || window.location.pathname);
    if (next !== shownRef.current) {
      // Unsaved edits: the accepted URL goes back at once while the site's dialog asks. Discard shows the item the URL
      // named (the view first, so the URL change that follows finds nothing to ask about). After Back/Forward it replaces
      // the accepted URL that was pushed back, so one more Back doesn't reopen the discarded item.
      const target = `${pathname}${query ? `?${query}` : ""}`;
      const wasPopped = popped.current;
      const show = () => {
        shownRef.current = next;
        recorded.current = null;
        setShownId(next);
        navigate(router, target, pathname, wasPopped ? "replace" : "push");
      };
      if (!agreed && !okToDiscard(show)) {
        const back = popped.current ? "push" : "replace";
        popped.current = false;
        return void navigate(router, accepted.current ?? hrefFor(shownRef.current), pathname, back);
      }
      shownRef.current = next;
      recorded.current = null;
      setShownId(next);
    }
    popped.current = false;
    accepted.current = `${pathname}${query ? `?${query}` : ""}`;
  }, [query, pathname, router, hrefFor, param, kind]);

  /** Opens an item, or closes the peek with null, after asking about unsaved edits. */
  const open = (id: string | null) => {
    if (id === shownRef.current) return;
    guardedNavigate(() => {
      // The view first, so the URL change that follows finds nothing to ask about.
      shownRef.current = id;
      recorded.current = null;
      setShownId(id);
      navigate(router, hrefFor(id), pathname);
    });
  };

  const recordLoaded = (id: string) => {
    if (recentKey && recorded.current !== id) writeRecent(recentKey, { kind: param, id, at: Date.now() });
    recorded.current = id;
  };

  return { shownId, open, recordLoaded };
}
