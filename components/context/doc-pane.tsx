"use client";

import { useEffect, useState } from "react";
import { Check, ExternalLink, FileText, Loader2, Pencil } from "lucide-react";
import {
  confirmContextDoc,
  ProblemError,
  saveContextDoc,
  type ContextDocEntry,
} from "@/components/context/api";
import { DocStateBadge } from "@/components/context/doc-state";
import { brandBase, translateDoc, TranslateToggle } from "@/components/languages/languages";
import { Markdown } from "@/components/context/markdown";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { guardedNavigate, useUnsavedGuard } from "@/components/context/unsaved";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { safeHttpUrl } from "@/shared";

type Props = {
  entry: ContextDocEntry;
  workspaceId: string;
  brandId: string;
  researchActive: boolean;
  onChanged: (entry: ContextDocEntry) => void;
  /** Called after a 409 so the board refetches the newest versions. */
  onStale: () => void;
  /** Hide the write controls from people whose role can't use them (default: shown). */
  canEdit?: boolean;
  canConfirm?: boolean;
};

function errorMessage(err: unknown, action: "save" | "confirm") {
  if (err instanceof ProblemError) {
    if (err.status === 409) {
      return action === "save"
        ? "Someone saved a newer version while you were editing. Your text is still here; saving again will build on the newest version."
        : "A newer version exists. We loaded it; review it before confirming.";
    }
    if (err.status === 403) {
      return action === "save"
        ? "You do not have permission to edit this document."
        : "You do not have permission to confirm brand context.";
    }
    return err.message;
  }
  return action === "save"
    ? "Could not save the draft."
    : "Could not confirm the document.";
}

export function DocPane({
  entry,
  workspaceId,
  brandId,
  researchActive,
  onChanged,
  onStale,
  canEdit = true,
  canConfirm: mayConfirm = true,
}: Props) {
  const { latest } = entry;
  const { fmt } = useBrandTimes(brandBase(workspaceId, brandId));
  // A malformed time would throw in the zone formatter: show it as sent.
  const savedAt = (iso: string) => (Number.isNaN(Date.parse(iso)) ? iso : fmt(iso, "full"));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  // The version the edit started from (as DraftEditor does): a newer one saved meanwhile must hit the 409, not be
  // overwritten. After a 409 the board refetches; once the newer version lands, saving builds on it.
  const [base, setBase] = useState<{ version: number | null; markdown: string }>({ version: null, markdown: "" });
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState<"save" | "confirm" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Translate: this version in the team language (machine translation, display only). A newer version shows the
  // original again; Edit always starts from the original.
  const [translation, setTranslation] = useState<{ version: number; markdown: string } | null>(null);
  const [translating, setTranslating] = useState(false);
  const translated = translation && translation.version === latest?.version ? translation.markdown : null;
  const dirty = editing && draft !== base.markdown;
  const newest = latest?.version ?? null;
  useEffect(() => {
    if (!conflict || newest === base.version) return;
    setBase((b) => ({ ...b, version: newest }));
    setConflict(false);
  }, [conflict, newest, base.version]);

  // Unsaved text: closing or reloading the tab asks first, and so does anything in the app that would close the
  // editor (guardedNavigate). The unsaved-changes bar saves or cancels this edit.
  useUnsavedGuard(dirty, { label: "this document", save: onSave, discard: () => setEditing(false) });

  function startEdit() {
    setDraft(latest?.markdown ?? "");
    setBase({ version: latest?.version ?? null, markdown: latest?.markdown ?? "" });
    setConflict(false);
    setError(null);
    setEditing(true);
  }

  function cancelEdit() {
    guardedNavigate(() => setEditing(false));
  }

  /** False when the save failed (the pane shows why); the unsaved-changes bar reads it. */
  async function onSave(): Promise<boolean> {
    setBusy("save");
    setError(null);
    try {
      const { doc } = await saveContextDoc(workspaceId, brandId, entry.kind, {
        markdown: draft,
        baseVersion: base.version,
      });
      onChanged({ ...entry, latest: doc });
      setEditing(false);
      return true;
    } catch (err) {
      setError(errorMessage(err, "save"));
      if (err instanceof ProblemError && err.status === 409) {
        setConflict(true);
        onStale();
      }
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function onConfirm() {
    if (!latest) return;
    setBusy("confirm");
    setError(null);
    try {
      const { doc } = await confirmContextDoc(
        workspaceId,
        brandId,
        entry.kind,
        latest.version,
      );
      onChanged({ ...entry, latest: doc, confirmed: doc });
    } catch (err) {
      setError(errorMessage(err, "confirm"));
      if (err instanceof ProblemError && err.status === 409) onStale();
    } finally {
      setBusy(null);
    }
  }

  const canConfirm = mayConfirm && latest?.status === "DRAFT" && !editing;

  async function onTranslate() {
    if (!latest) return;
    setTranslating(true);
    setError(null);
    try {
      setTranslation({ version: latest.version, markdown: await translateDoc(brandBase(workspaceId, brandId), entry.kind, latest.version) });
    } catch (err) {
      setError(err instanceof ProblemError ? err.message : "Couldn't translate the document. Try again.");
    } finally {
      setTranslating(false);
    }
  }

  return (
    <article
      aria-labelledby="doc-title"
      className="flex min-w-0 flex-col gap-5 rounded-card border border-card-line bg-card p-5 sm:p-6 lg:p-8"
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
        <div className="flex flex-col gap-2">
          <h2
            id="doc-title"
            className="font-display text-feature"
          >
            {entry.title}
          </h2>
          <div className="flex flex-wrap items-center gap-3 text-meta text-muted-foreground">
            <DocStateBadge entry={entry} />
            {latest ? (
              <>
                <span className="tabular-nums">v{latest.version}</span>
                <span>
                  {latest.createdBy === "agent"
                    ? "Research agent"
                    : "Edited by your team"}
                </span>
                <span>{savedAt(latest.createdAt)}</span>
              </>
            ) : null}
          </div>
        </div>
        {!editing ? (
          <div className="flex flex-wrap items-center gap-2">
            {canEdit ? (
            <Button
              variant="outline"
              size="md"
              onClick={startEdit}
              disabled={busy !== null}
            >
              <Pencil />
              {latest ? "Edit" : "Write it yourself"}
            </Button>
            ) : null}
            {canConfirm ? (
              <Button
                variant="outline"
                size="md"
                onClick={() => void onConfirm()}
                disabled={busy !== null}
              >
                {busy === "confirm" ? (
                  <Loader2 className="animate-spin motion-reduce:animate-none" />
                ) : (
                  <Check />
                )}
                {busy === "confirm" ? "Marking…" : "Mark reviewed"}
              </Button>
            ) : null}
            {latest ? (
              <TranslateToggle on={!!translated} busy={translating} onTranslate={() => void onTranslate()} onOriginal={() => setTranslation(null)} />
            ) : null}
          </div>
        ) : null}
      </header>

      {error ? (
        <p
          role="alert"
          className="rounded-inset border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}

      {editing ? (
        <div className="flex flex-col gap-3">
          <label htmlFor="doc-editor" className="text-xs text-muted-foreground">
            Markdown. Saving creates a new version. Agents use it from their next run.
            {base.version !== null ? ` Saving will build on v${base.version}.` : ""}
          </label>
          <Textarea
            id="doc-editor"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="min-h-[24rem] font-mono text-sm leading-relaxed"
            disabled={busy === "save"}
          />
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={cancelEdit}
              disabled={busy === "save"}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => void onSave()}
              disabled={
                busy === "save" || !draft.trim() || !dirty
              }
            >
              {busy === "save" ? (
                <Loader2 className="animate-spin motion-reduce:animate-none" />
              ) : null}
              Save draft
            </Button>
          </div>
        </div>
      ) : latest ? (
        <Markdown variant="document" source={translated ?? latest.markdown} />
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-border px-6 py-10">
          <FileText className="size-5 text-primary" aria-hidden="true" />
          <p className="font-display text-card-title">Not generated yet.</p>
          <p className="max-w-md text-body text-muted-foreground">
            {researchActive
              ? "The Research agent is working on it. This page updates on its own."
              : "Re-run research to draft it from your website, or write it yourself."}
          </p>
        </div>
      )}

      {!editing && latest && latest.sources.length > 0 ? (
        <section
          aria-labelledby="doc-sources"
          className="flex flex-col gap-3 border-t border-border pt-5"
        >
          <h3
            id="doc-sources"
            className="text-section text-muted-foreground"
          >
            Sources ({latest.sources.length})
          </h3>
          <ul className="flex flex-col gap-2 text-sm">
            {latest.sources.map((source, i) => {
              const href = safeHttpUrl(source.url)?.href ?? null;
              return (
                <li key={`${source.url}-${i}`} className="min-w-0">
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex max-w-full items-center gap-1.5 text-link underline underline-offset-4 hover:decoration-2"
                    >
                      <span className="truncate">
                        {source.title || source.url}
                      </span>
                      <ExternalLink
                        className="size-3 shrink-0"
                        aria-hidden="true"
                      />
                    </a>
                  ) : (
                    <span className="break-all text-muted-foreground">
                      {source.title || source.url}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
