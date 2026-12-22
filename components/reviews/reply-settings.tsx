"use client";

import { useCallback, useId, useState } from "react";
import { ApiError, errorMessage } from "@/components/settings/api";
import { ListSkeleton, LoadError, formatDate, useLoad } from "@/components/settings/shared";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { PageSection } from "@/components/ui/page-section";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { brandApi } from "@/lib/data-api";
import { replyApi, SETTINGS_LIMITS, type ReplyMode, type ReplySettings, type ReplySettingsChange } from "@/lib/google-business";

/**
 * DRAFT consent wording for the owner to approve (plan choice 18), English and French. Not approved yet: the panel says
 * so. The server records consent against its own CONSENT_TEXT version (server/google/review-reply-settings.ts); once the
 * owner approves this wording it goes into CONSENT_TEXT there, and CONSENT_APPROVED here turns true.
 */
export const CONSENT_DRAFT = {
  en:
    "We agree that the app may post replies to our Google reviews without a person approving each one. The replies are " +
    "written by AI, only for reviews with the star ratings chosen above, and only after the hold time, during which " +
    "anyone on our team can stop them. We can turn this off at any time.",
  fr:
    "Nous acceptons que l'application publie des réponses à nos avis Google sans qu'une personne valide chacune d'elles. " +
    "Les réponses sont rédigées par une IA, uniquement pour les avis ayant le nombre d'étoiles choisi ci-dessus, et " +
    "seulement après le délai d'attente, pendant lequel toute personne de notre équipe peut les arrêter. Nous pouvons " +
    "désactiver cette option à tout moment.",
} as const;
export const CONSENT_APPROVED = false;

const MODES: readonly { value: ReplyMode; label: string }[] = [
  { value: "OFF", label: "Off" },
  { value: "APPROVAL", label: "Approve each reply" },
  { value: "AUTO", label: "Automatic" },
];

const MODE_WHY: Record<ReplyMode, string> = {
  OFF: "The app doesn't draft replies. You can still reply by hand below.",
  APPROVAL: "The app drafts a reply to each new review; a person approves, edits or skips it.",
  AUTO: "4 and 5 star reviews that pass every check are posted after the hold. All others wait for a person.",
};

type Form = { mode: ReplyMode; stars: number[]; ratingOnly: boolean; signature: string; hold: string; cap: string; agree: boolean };

const formOf = (s: ReplySettings): Form => ({ mode: s.mode, stars: [...s.autoStars].sort(), ratingOnly: s.ratingOnly, signature: s.signature ?? "", hold: String(s.holdMinutes), cap: String(s.dailyCap), agree: false });

const whole = (v: string, [min, max]: readonly [number, number]) => (/^\d+$/.test(v.trim()) && +v >= min && +v <= max ? +v : null);

/** What a save sends: only the fields that changed, the version read, and consent when it is being given. Null: a field is invalid. */
export function settingsChange(s: ReplySettings, f: Form): ReplySettingsChange | null {
  const hold = whole(f.hold, SETTINGS_LIMITS.hold);
  const cap = whole(f.cap, SETTINGS_LIMITS.cap);
  const signature = f.signature.trim();
  if (hold === null || cap === null || signature.length > SETTINGS_LIMITS.signature) return null;
  const c: ReplySettingsChange = { version: s.version };
  if (f.mode !== s.mode) c.mode = f.mode;
  if (f.stars.join() !== [...s.autoStars].sort().join()) c.autoStars = f.stars;
  if (f.ratingOnly !== s.ratingOnly) c.ratingOnly = f.ratingOnly;
  if (signature !== (s.signature ?? "")) c.signature = signature || null;
  if (hold !== s.holdMinutes) c.holdMinutes = hold;
  if (cap !== s.dailyCap) c.dailyCap = cap;
  if (f.mode === "AUTO" && !s.consent.valid && f.agree) {
    c.consent = true;
    c.consentVersion = s.consentText.version;
  }
  return c;
}

/**
 * Reply settings on /reviews (plan choice 20a): mode, the stars that may post automatically, rating-only reviews,
 * signature, hold and daily cap, and the business's consent for automatic replies (who and when, stamped by the server).
 * Everyone with inbox.read sees them; only workspace.manage holders change them (the server checks again).
 */
export function ReplySettingsPanel({ w, b, canEdit }: { w: string; b: string; canEdit: boolean }) {
  const fetcher = useCallback(() => replyApi.settings(w, b).then((r) => r.settings), [w, b]);
  const { state, reload, set } = useLoad(fetcher);
  const { zones } = useBrandTimes(brandApi(w, b));

  let body;
  if (state.kind === "loading") body = <ListSkeleton label="Loading reply settings" rows={2} rowClass="h-12" />;
  else if (state.kind === "forbidden") body = <p className="text-sm text-muted-foreground">You can&apos;t see this business&apos;s reply settings.</p>;
  else if (state.kind === "error") body = <LoadError message={state.message} onRetry={reload} />;
  else body = <SettingsForm key={state.data.version} settings={state.data} canEdit={canEdit} zones={zones} onSaved={set} onReload={reload} w={w} b={b} />;

  return (
    <PageSection id="reply-settings" title="Reply settings" description="How the app answers new Google reviews for this business.">
      {body}
    </PageSection>
  );
}

function SettingsForm({ w, b, settings: s, canEdit, zones, onSaved, onReload }: {
  w: string;
  b: string;
  settings: ReplySettings;
  canEdit: boolean;
  zones: Parameters<typeof formatDate>[1];
  onSaved(s: ReplySettings): void;
  onReload(): void;
}) {
  const [f, setF] = useState<Form>(() => formOf(s));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ text: string; stale: boolean } | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const agreeId = useId();
  const consentId = useId();
  const edit = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  const change = settingsChange(s, f);
  const changed = !!change && Object.keys(change).length > 1;
  const needsAgree = f.mode === "AUTO" && !s.consent.valid && !f.agree;
  const consentAgain = !s.consent.valid && s.consent.at !== null;

  const put = async (c: ReplySettingsChange, done: (busy: boolean) => void) => {
    done(true);
    setError(null);
    try {
      onSaved((await replyApi.saveSettings(w, b, c)).settings);
    } catch (e) {
      setError({ text: errorMessage(e, "Couldn't save the settings. Try again."), stale: e instanceof ApiError && e.status === 409 });
      done(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {!canEdit ? <p className="text-sm text-muted-foreground">Only people who manage the workspace can change these settings.</p> : null}
      {s.mode === "AUTO" && s.effectiveMode !== "AUTO" ? (
        <Notice tone="warning" title="Consent needed again">The consent text changed since it was given. Until someone agrees again, every reply waits for approval.</Notice>
      ) : null}
      <fieldset disabled={!canEdit || saving} className="flex flex-col gap-5">
        <legend className="sr-only">Reply settings</legend>
        <div className="flex flex-col gap-1.5">
          <SegmentedRadios label="Reply mode" name="reply-mode" value={f.mode} onChange={(mode) => edit({ mode })} options={MODES} size="sm" scrollable />
          <p className="text-xs text-muted-foreground">{MODE_WHY[f.mode]}</p>
        </div>

        {f.mode === "AUTO" ? (
          <fieldset className="flex flex-col gap-2 text-sm">
            <legend className="mb-1 text-muted-foreground">Stars that may get an automatic reply</legend>
            <div className="flex flex-wrap gap-4">
              {[5, 4].map((n) => (
                <label key={n} className="inline-flex min-h-11 items-center gap-2">
                  <input type="checkbox" className="size-4 accent-primary" checked={f.stars.includes(n)} onChange={(e) => edit({ stars: (e.target.checked ? [...f.stars, n] : f.stars.filter((x) => x !== n)).sort() })} />
                  {n} stars
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Reviews with 1 to 3 stars always go to a person.</p>
            <label className="inline-flex min-h-11 items-center gap-2">
              <input type="checkbox" className="size-4 accent-primary" checked={f.ratingOnly} onChange={(e) => edit({ ratingOnly: e.target.checked })} />
              Also reply automatically to reviews with stars and no words
            </label>
          </fieldset>
        ) : null}

        {f.mode !== "OFF" ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Signature (optional)" hint={`Added under each reply, up to ${SETTINGS_LIMITS.signature} characters.`} error={f.signature.trim().length > SETTINGS_LIMITS.signature ? "Too long." : undefined}>
              {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} value={f.signature} onChange={(e) => edit({ signature: e.target.value })} placeholder="The Bois & Chiffons team" autoComplete="off" />}
            </Field>
            {f.mode === "AUTO" ? (<>
            <Field label="Hold before an automatic reply (minutes)" hint="Time to skip a reply before it posts." error={whole(f.hold, SETTINGS_LIMITS.hold) === null ? `A whole number from ${SETTINGS_LIMITS.hold[0]} to ${SETTINGS_LIMITS.hold[1]}.` : undefined}>
              {({ id, describedBy, invalid }) => <Input id={id} inputMode="numeric" aria-describedby={describedBy} aria-invalid={invalid || undefined} value={f.hold} onChange={(e) => edit({ hold: e.target.value })} />}
            </Field>
            <Field label="Automatic replies a day, at most" hint="Per location. More wait for the next day." error={whole(f.cap, SETTINGS_LIMITS.cap) === null ? `A whole number from ${SETTINGS_LIMITS.cap[0]} to ${SETTINGS_LIMITS.cap[1]}.` : undefined}>
              {({ id, describedBy, invalid }) => <Input id={id} inputMode="numeric" aria-describedby={describedBy} aria-invalid={invalid || undefined} value={f.cap} onChange={(e) => edit({ cap: e.target.value })} />}
            </Field>
            </>) : null}
          </div>
        ) : null}

        {f.mode === "AUTO" || s.consent.at ? (
          <section aria-labelledby={consentId} className="flex flex-col gap-2 rounded-lg bg-muted/50 px-4 py-3 text-sm">
            <h3 id={consentId} className="font-medium">Consent for automatic replies</h3>
            {!CONSENT_APPROVED ? <p className="text-xs font-medium text-warning-ink">Draft wording: not yet approved by the owner.</p> : null}
            <p lang="en" className="whitespace-pre-wrap">{CONSENT_DRAFT.en}</p>
            <p lang="fr" className="whitespace-pre-wrap text-muted-foreground">{CONSENT_DRAFT.fr}</p>
            {s.consent.valid && s.consent.at ? (
              <p className="text-xs text-muted-foreground">Given by {s.consent.by?.name ?? "a former member"} on {formatDate(s.consent.at, zones)}.</p>
            ) : consentAgain ? (
              <p className="text-xs text-warning-ink">Consent needed again: it was given on {formatDate(s.consent.at!, zones)} for an earlier text.</p>
            ) : null}
            {f.mode === "AUTO" && !s.consent.valid ? (
              <label htmlFor={agreeId} className="inline-flex min-h-11 items-center gap-2">
                <input id={agreeId} type="checkbox" className="size-4 accent-primary" checked={f.agree} onChange={(e) => edit({ agree: e.target.checked })} />
                I agree to this on behalf of the business
              </label>
            ) : null}
            {s.consent.valid && canEdit ? (
              <div>
                <Button size="sm" variant="outline" disabled={withdrawing || saving} onClick={() => void put({ version: s.version, consent: false }, setWithdrawing)}>
                  {withdrawing ? "Withdrawing…" : "Withdraw consent"}
                </Button>
                <p className="mt-1 text-xs text-muted-foreground">Automatic replies stop at once; replies on hold go back to waiting for approval.</p>
              </div>
            ) : null}
          </section>
        ) : null}
      </fieldset>

      {canEdit ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => change && void put(change, setSaving)} disabled={saving || !changed || needsAgree}>{saving ? "Saving…" : "Save reply settings"}</Button>
          {changed ? <Button variant="ghost" disabled={saving} onClick={() => setF(formOf(s))}>Cancel</Button> : null}
          {needsAgree ? <p className="text-xs text-muted-foreground">Automatic replies need the consent above first.</p> : null}
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-destructive">{error.text}</span>
          {error.stale ? <Button size="sm" variant="outline" onClick={onReload}>Refresh</Button> : null}
        </div>
      ) : null}
    </div>
  );
}
