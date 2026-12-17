"use client";

import { useCallback, useState, type ReactNode } from "react";
import { request } from "@/components/settings/api";
import { LoadError, useLoad } from "@/components/settings/shared";
import { HELP, NOTIFICATIONS, SwitchBars } from "@/components/settings/settings-skeletons";
import { SettingsTab } from "@/components/settings/settings-frame";
import { ReportProblemButton } from "@/components/support/report-problem";
import { buttonVariants } from "@/components/ui/button";
import { PageSection } from "@/components/ui/page-section";
import { LoadingArea, Reveal, useReveal } from "@/components/ui/skeleton";
import { readPush, turnOffPush, turnOnPush } from "@/lib/push";

/**
 * Settings → My account: what is the person's own, not the team's, so every role has it. `digest`: the digest flag is on.
 * `problemNotices`: they manage connections, so the bell tells them about failing ones. `push`: they can open workflows
 * (agents.read), so this browser may notify them of one.
 */
export function AccountTab({ workspaceId, digest, problemNotices, push = false }: { workspaceId: string; digest: boolean; problemNotices: boolean; push?: boolean }) {
  return (
    <SettingsTab>
      {digest || problemNotices ? (
        <PageSection {...NOTIFICATIONS}>
          {problemNotices ? <OwnSetting url="/api/v1/me/problem-notices" field="on" label="Tell me when a connection or sync fails" /> : null}
          {digest ? <OwnSetting url="/api/v1/me/digest-email" field="email" label="Email me the weekly digest" /> : null}
        </PageSection>
      ) : null}
      <PageSection
        {...HELP}
        actions={<ReportProblemButton workspaceId={workspaceId} askPage className={buttonVariants({ variant: "outline" })} />}
      />
      {push ? <PushSetting /> : null}
    </SettingsTab>
  );
}

/** A person's own on/off setting, saved as it is ticked; a failed save puts the tick back and says so. */
function OwnSetting<K extends string>({ url, field, label }: { url: string; field: K; label: string }) {
  const fetcher = useCallback(() => request<Record<K, boolean>>(url), [url]);
  const { state, reload, set } = useLoad(fetcher, { cacheKey: url });
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  if (state.kind === "loading") return <Reveal loading><LoadingArea label="Loading your setting"><SwitchBars /></LoadingArea></Reveal>;
  if (state.kind !== "ready") return <LoadError message={state.kind === "error" ? state.message : "You can't change this setting."} onRetry={reload} />;
  const saved = state.data;
  async function save(on: boolean) {
    if (saving) return;
    const next = { [field]: on } as Record<K, boolean>;
    setSaving(true);
    setFailed(false);
    set(next);
    try {
      set(await request<Record<K, boolean>>(url, { method: "PUT", body: JSON.stringify(next) }));
    } catch {
      set(saved);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Reveal loading={false}>
      <div>
        <SwitchRow label={label} checked={saved[field]} busy={saving} onChange={(on) => void save(on)} />
        {failed ? <p role="alert" className="mt-1 text-sm text-destructive">We couldn’t save that. Try again in a moment.</p> : null}
      </div>
    </Reveal>
  );
}

function SwitchRow({ label, checked, busy, disabled, describedBy, onChange }: { label: string; checked: boolean; busy: boolean; disabled?: boolean; describedBy?: string; onChange: (on: boolean) => void }) {
  return (
    <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm pointer-coarse:min-h-11 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
      <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={checked} disabled={disabled} aria-busy={busy} aria-describedby={describedBy} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

/**
 * This browser's workflow notifications (lib/push.ts). Last on the tab and drawn only once the server says it has push
 * (a server without keys has none), so it never takes a place it then gives up and nothing above it moves.
 */
function PushSetting() {
  const { state, reload, set } = useLoad(readPush, { cacheKey: "push" });
  const [pending, setPending] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const reveal = useReveal(state.kind === "loading");
  if (state.kind === "loading" || state.kind === "forbidden") return null;
  const section = (body: ReactNode) => (
    <div className={reveal}>
      <PageSection
        id="push-notifications"
        title="Browser notifications"
        description={<span id="push-help">For this browser only. The message names the business and can show on a locked screen. It never includes post text.</span>}
      >
        {body}
      </PageSection>
    </div>
  );
  if (state.kind === "error") return section(<LoadError message={state.message} onRetry={reload} />);
  const { status, publicKey } = state.data;
  if (status === "hidden" || !publicKey) return null;
  async function save(on: boolean) {
    if (pending !== null) return;
    setPending(on);
    setFailed(false);
    try {
      if (!on) await turnOffPush();
      set({ publicKey, status: on ? await turnOnPush(publicKey!) : "off" });
    } catch {
      setFailed(true);
    } finally {
      setPending(null);
    }
  }
  const why = status === "unsupported" ? "This browser can’t show notifications from this site."
    : status === "blocked" ? "Notifications are blocked for this site. Allow them in your browser’s site settings, then reload this page."
    : null;
  return section(
    <>
      <SwitchRow
        label="Notify me in this browser when a workflow needs me or finishes"
        checked={pending ?? status === "on"}
        busy={pending !== null}
        disabled={!!why}
        describedBy={why ? "push-help push-why" : "push-help"}
        onChange={(on) => void save(on)}
      />
      <p id="push-why" role="status" className={why ? "mt-1 text-sm text-muted-foreground" : undefined}>{why}</p>
      {failed ? <p role="alert" className="mt-1 text-sm text-destructive">We couldn’t save that. Try again in a moment.</p> : null}
    </>,
  );
}
