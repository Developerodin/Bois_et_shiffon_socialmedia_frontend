"use client";

import { useCallback, useState } from "react";
import { LanguagesIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { brandBase, LanguageSelects, languagesApi, rememberLanguages } from "@/components/languages/languages";
import { errorMessage } from "@/components/settings/api";
import { LoadedSection, useLoad } from "@/components/settings/shared";
import { SettingsTab } from "@/components/settings/settings-frame";
import type { ContentLanguage } from "@/shared";

type Choice = { work: ContentLanguage; post: ContentLanguage };

/**
 * Settings → Languages: the business's team working language (what agents write for the team) and post language (what
 * customers read). One pair per business, so changing it changes it for the whole team; agents use it from their next run.
 */
export function LanguagesTab({ workspaceId, brandId, canEdit }: { workspaceId: string; brandId: string; canEdit: boolean }) {
  const base = brandBase(workspaceId, brandId);
  const fetcher = useCallback(() => languagesApi.get(base), [base]);
  const { state, reload, set } = useLoad(fetcher, { cacheKey: `languages:${workspaceId}:${brandId}` });
  const [choice, setChoice] = useState<Choice | null>(null);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(shown: Choice) {
    setSaving(true);
    setNote(null);
    try {
      const next = await languagesApi.save(base, { workLanguage: shown.work, contentLanguage: shown.post });
      rememberLanguages(base, next);
      setChoice(null);
      // The answer is the saved pair: shown and cached now, no second read.
      set(next);
      setNote({ ok: true, text: "Saved. Agents use these languages from their next run." });
    } catch (e) {
      setNote({ ok: false, text: errorMessage(e, "Couldn't save the languages. Try again.") });
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsTab>
      <LoadedSection
        id="languages"
        title="Languages"
        description="For this business and everyone on its team. Ideas or documents already written stay as they are; use Translate on them to read them in another language."
        state={state}
        onRetry={reload}
        loadingLabel="Loading languages"
        loadingRows={2}
        forbidden={
          <EmptyState
            icon={LanguagesIcon}
            title="You can't see this business's languages"
            description="Ask an owner or admin for access."
          />
        }
      >
        {(saved) => {
          const shown = choice ?? { work: saved.workLanguage ?? "en", post: saved.contentLanguage ?? "fr" };
          const changed = shown.work !== saved.workLanguage || shown.post !== saved.contentLanguage;
          return (
            <div className="flex max-w-xl flex-col gap-5">
              <LanguageSelects work={shown.work} post={shown.post} onChange={setChoice} disabled={!canEdit || saving} />
              {canEdit ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Button onClick={() => void save(shown)} disabled={saving || !changed}>
                    {saving ? "Saving…" : "Save languages"}
                  </Button>
                  {note ? (
                    <p role={note.ok ? "status" : "alert"} className={note.ok ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>
                      {note.text}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Ask an owner or admin to change these.</p>
              )}
            </div>
          );
        }}
      </LoadedSection>
    </SettingsTab>
  );
}
