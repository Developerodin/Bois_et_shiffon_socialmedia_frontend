"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { usePathname, useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Search, X } from "lucide-react";
import { SEARCH_MAX as MAX, SEARCH_MIN as MIN, type SearchResultDto, type SearchResultsDto } from "@/shared";
import { guardedNavigate } from "@/components/context/unsaved";
import { ApiError, errorMessage } from "@/components/settings/api";
import { CREDITS_POPOVER_ID } from "@/components/shell/credits-chip";
import { SHELL_STROKE, tool } from "@/components/shell/icon";
import { SearchHit } from "@/components/shell/search-hit";
import { Input } from "@/components/ui/input";
import { searchBrand } from "@/lib/tasks-api";
import { navigate, postHref, samePage, taskHref } from "@/lib/workspace-view";

const KINDS = [
  { key: "tasks", label: "Tasks" },
  { key: "projects", label: "Projects" },
  { key: "posts", label: "Posts" },
  { key: "products", label: "Products" },
  { key: "campaigns", label: "Campaigns" },
] as const;
const DEBOUNCE_MS = 250;

/** The results in kind order (tasks, projects, posts, products, campaigns), kinds with nothing left out. */
export function groupResults(r: SearchResultsDto): { label: string; items: SearchResultDto[] }[] {
  return KINDS.filter((k) => r[k.key].length > 0).map((k) => ({ label: k.label, items: r[k.key] }));
}

/** Where a result opens: tasks in a task peek, posts in the Overview's, projects on their page, products and campaigns filtered. */
export function resultHref(r: SearchResultDto, pathname: string, search: string): string {
  const id = encodeURIComponent(r.id);
  switch (r.kind) {
    case "task":
      return taskHref(pathname, search, r.id);
    case "project":
      return `/projects/${id}`;
    case "post":
      return postHref(pathname, search, r.id);
    case "product":
      return `/products?${new URLSearchParams({ q: r.title })}`;
    case "campaign":
      return `/calendar?cf_campaignId=${id}`;
  }
}

/** A dialog other than this search is open (one that is fading out is not). */
export function anotherDialogOpen(): boolean {
  return !!document.querySelector(':is([role="dialog"]:not([data-search]), [role="alertdialog"]):not([data-state="closed"])');
}

/**
 * Where the panel sits: its field row lies over the Search button, as wide as 576 px, moved left just enough to keep
 * 16 px from the window's edge (a phone: the window's width less 8 px a side). `--search-from` is the mask it unfolds
 * from, the button's outline. Without a button on screen: at the top centre and no mask, so it fades in.
 */
export function searchPlacement(button: { left: number; top: number; width: number; height: number }, viewport: { width: number; height: number }): CSSProperties & { "--search-from"?: string } {
  const edge = viewport.width < 640 ? 8 : 16;
  const width = Math.min(viewport.width < 640 ? Infinity : 576, viewport.width - 2 * edge);
  const onScreen = button.width > 0 && button.height > 0 && button.left >= 0 && button.top >= 0 && button.left + button.width <= viewport.width && button.top + button.height <= viewport.height;
  if (!onScreen) return { top: edge, left: (viewport.width - width) / 2, width };
  const left = Math.max(edge, Math.min(button.left, viewport.width - edge - width));
  return {
    top: button.top,
    left,
    width,
    "--search-from": `inset(0 ${left + width - button.left - button.width}px calc(100% - ${button.height}px) ${button.left - left}px round 16px)`,
  };
}

/** The empty answer's text: "Searching…" while what's typed has moved on from the term it answers. */
export function noMatchText(term: string, typed: string): string {
  return term === typed.trim() ? `Nothing matches “${term}”.` : "Searching…";
}

type State = { kind: "idle" } | { kind: "loading" } | { kind: "done"; results: SearchResultsDto; term: string } | { kind: "error"; message: string };

/**
 * Top-bar search over the active business (flag `tasks`, brand.read): Ctrl/Cmd+K opens it, typing searches after a
 * 250 ms pause, Enter opens the first result. The server allows 30 searches a minute; past that it says so quietly.
 * The panel unfolds from the button (searchPlacement; `.search-motion` in globals.css), and the field has focus from the
 * first frame, so letters typed at once are kept.
 */
export function SearchBox({ base }: { base: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const [place, setPlace] = useState<ReturnType<typeof searchPlacement>>({});
  const [byKeys, setByKeys] = useState(false);
  // A result was picked: the page is changing, so the panel fades instead of folding back.
  const [picked, setPicked] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const hintId = useId();

  const measure = () => button.current && setPlace(searchPlacement(button.current.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }));
  // What the last search held is cleared here, not on closing, so the panel doesn't empty while it folds.
  const show = (keys: boolean) => {
    // The credits box is drawn above every dialog.
    document.getElementById(CREDITS_POPOVER_ID)?.hidePopover?.();
    measure();
    setByKeys(keys);
    setPicked(false);
    setQ("");
    setState({ kind: "idle" });
    setOpen(true);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        // Another dialog is open (a new task, a confirm): leave it be rather than stack search over it.
        if (anotherDialogOpen()) return;
        e.preventDefault();
        if (!open) show(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Focus doesn't wait for the panel: back to the button as it starts to fold, into the field if it is opened again by then.
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const back = button.current;
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      back?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const term = q.trim();
    if (term.length < MIN) return setState({ kind: "idle" });
    const ctrl = new AbortController();
    setState((s) => (s.kind === "done" ? s : { kind: "loading" }));
    const t = setTimeout(() => {
      searchBrand(base, term.slice(0, MAX), ctrl.signal).then(
        (results) => setState({ kind: "done", results, term }),
        (e) => {
          if (ctrl.signal.aborted) return;
          setState({ kind: "error", message: e instanceof ApiError && e.status === 429 ? "That's a lot of searches. Wait a minute, then try again." : errorMessage(e, "Couldn't search. Try again.") });
        },
      );
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, open, base]);

  const go = (r: SearchResultDto) => {
    const href = resultHref(r, pathname, window.location.search);
    // Leaving this page: ask about unsaved work here (a page's own peek asks itself when its URL changes).
    const go = () => {
      setPicked(true);
      setOpen(false);
      navigate(router, href, pathname);
    };
    if (samePage(href, pathname)) go();
    else guardedNavigate(go);
  };

  const groups = state.kind === "done" ? groupResults(state.results) : [];
  // Enter waits for the answer to what is typed now, not the one shown from a moment ago.
  const first = state.kind === "done" && state.term === q.trim() ? groups[0]?.items[0] : undefined;

  return (
    <>
      <button ref={button} type="button" onClick={() => show(false)} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" className={tool}>
        <Search className="size-5" strokeWidth={SHELL_STROKE} aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">Search</span>
        <kbd aria-hidden="true" className="hidden rounded-md border border-border px-1.5 text-xs font-normal text-muted-foreground lg:inline">
          Ctrl K
        </kbd>
      </button>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay data-fade="" data-keys={byKeys || undefined} className="search-motion fixed inset-0 z-50 bg-overlay" />
          <Dialog.Content
            data-search=""
            data-fade={picked || !place["--search-from"] || undefined}
            data-keys={byKeys || undefined}
            style={place}
            className="search-motion fixed z-50 rounded-2xl bg-card text-card-foreground shadow-lg ring-1 ring-border"
          >
            <Dialog.Title className="sr-only">Search this business</Dialog.Title>
            <Search className="pointer-events-none absolute left-3 top-3 size-5" strokeWidth={SHELL_STROKE} aria-hidden="true" />
            <Input
              ref={input}
              type="search"
              autoFocus
              value={q}
              maxLength={MAX}
              placeholder="Type at least 3 letters"
              aria-label="Search"
              aria-describedby={hintId}
              aria-controls={listId}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && first) {
                  e.preventDefault();
                  go(first);
                }
              }}
              // The browser's own clear button would be a second cross beside Close.
              className="h-11 rounded-2xl border-transparent pl-10 pr-12 focus-visible:ring-inset [&::-webkit-search-cancel-button]:hidden"
            />
            <Dialog.Description id={hintId} className="review-fade-in px-3 pt-2 text-sm text-muted-foreground text-pretty">
              Tasks, projects, posts, products and campaigns. Enter opens the first result.
            </Dialog.Description>
            <div id={listId} aria-live="polite" className="max-h-[50vh] min-h-12 overflow-y-auto px-1 py-1">
              {state.kind === "loading" ? (
                <p className="px-2 py-2 text-sm text-muted-foreground">Searching…</p>
              ) : state.kind === "error" ? (
                <p className="px-2 py-2 text-sm text-muted-foreground">{state.message}</p>
              ) : state.kind === "done" && !groups.length ? (
                <p className="px-2 py-2 text-sm text-muted-foreground">{noMatchText(state.term, q)}</p>
              ) : (
                groups.map((g) => (
                  <section key={g.label} aria-label={g.label} className="py-1">
                    <h3 className="px-2 py-1 text-xs font-medium text-muted-foreground">{g.label}</h3>
                    <ul>
                      {g.items.map((r) => (
                        <li key={`${r.kind}:${r.id}`}>
                          <button type="button" onClick={() => go(r)} className="w-full rounded-lg px-2 py-2 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            <SearchHit hit={r} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))
              )}
            </div>
            <Dialog.Close className="absolute right-0 top-0 inline-flex size-11 items-center justify-center rounded-2xl text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <X className="size-4" />
              <span className="sr-only">Close</span>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
