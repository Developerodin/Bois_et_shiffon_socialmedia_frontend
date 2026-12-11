"use client";

import { useCallback, useState } from "react";
import { LanguagesIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { brandBase, LanguageSelects, languagesApi, rememberLanguages } from "@/components/languages/languages";
import { LoadedSection, SaveRow, useLoad, useSingleSave } from "@/components/settings/shared";
import { SettingsTab } from "@/components/settings/settings-frame";
import { languageName, type ContentLanguage } from "@/shared";

type Choice = { work: ContentLanguage; post: ContentLanguage };
const same = (a: Choice, b: Choice) => a.work === b.work && a.post === b.post;
/** Who can change these (context.edit), for read-only roles: Time & scheduling's words for the same permission. */
const ASK = "Ask someone who edits the business context to change these.";

/**
 * Settings → Languages: the business's team working language (what agents write for the team) and post language (what
 * customers read). One pair per business, so changing it changes it for the whole team; agents use it from their next run.
 * Two people saving different pairs: the last save wins.
 */
export function LanguagesTab({ workspaceId, brandId, canEdit }: { workspaceId: string; brandId: string; canEdit: boolean }) {
  const base = brandBase(workspaceId, brandId);
  const fetcher = useCallback(() => languagesApi.get(base), [base]);
  const { state, reload, set } = useLoad(fetcher, { cacheKey: `languages:${workspaceId}:${brandId}` });
  const [choice, setChoice] = useState<Choice | null>(null);
  const saved = state.kind === "ready" ? state.data : null;
  // What shows untouched: the saved pair, English and French where the business never chose.
  const start: Choice = { work: saved?.workLanguage ?? "en", post: saved?.contentLanguage ?? "fr" };
  const shown = choice ?? start;
  // Two questions, not one: `dirty` is the person's own change (Cancel, the unsaved guard); `canSave` is whether a save
  // would store anything new, so a business that never chose can save the pair it is shown without having touched it.
  const dirty = !!saved && !same(shown, start);
  const canSave = !!saved && (shown.work !== saved.workLanguage || shown.post !== saved.contentLanguage);

  const { save: patch, saving, note, setNote } = useSingleSave(async () => {
    const next = await languagesApi.save(base, { workLanguage: shown.work, contentLanguage: shown.post });
    rememberLanguages(base, next);
    setChoice(null);
    // The answer is the saved pair: shown and cached now, no second read.
    set(next);
    return "Saved. Agents use these languages from their next run.";
  }, "Couldn't save the languages. Try again.");
  // Nothing new to store: nothing to send.
  const save = (): Promise<boolean> => (canSave ? patch() : Promise.resolve(true));
  useUnsavedGuard(canEdit && dirty, { label: "the languages", save, discard: () => setChoice(null) });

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
        {() =>
          canEdit ? (
            <div className="max-w-xl">
              <LanguageSelects
                work={shown.work}
                post={shown.post}
                onChange={(next) => {
                  setNote(null);
                  // Picked back to what was there: no choice left.
                  setChoice(same(next, start) ? null : next);
                }}
                disabled={saving}
              />
              {/* SaveRow's `dirty` only shows why Save is off, so it gets canSave. */}
              <SaveRow
                label="Save languages"
                onSave={() => void save()}
                saving={saving}
                canSave={canSave}
                dirty={canSave}
                why="Change a language to save."
                whyId="languages-why"
                note={note}
              >
                {dirty && (
                  <Button variant="ghost" onClick={() => (setChoice(null), setNote(null))} disabled={saving}>
                    Cancel
                  </Button>
                )}
              </SaveRow>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 text-sm">
              <p>Team language: {languageName(shown.work)}</p>
              <p>Post language: {languageName(shown.post)}</p>
              <p className="mt-2.5 text-muted-foreground">{ASK}</p>
            </div>
          )
        }
      </LoadedSection>
    </SettingsTab>
  );
}
