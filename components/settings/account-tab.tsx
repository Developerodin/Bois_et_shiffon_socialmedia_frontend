"use client";

import { useCallback, useState } from "react";
import { request } from "@/components/settings/api";
import { LoadError, useLoad } from "@/components/settings/shared";
import { HELP, NOTIFICATIONS, SwitchBars } from "@/components/settings/settings-skeletons";
import { SettingsTab } from "@/components/settings/settings-frame";
import { ReportProblemButton } from "@/components/support/report-problem";
import { buttonVariants } from "@/components/ui/button";
import { PageSection } from "@/components/ui/page-section";
import { LoadingArea, Reveal } from "@/components/ui/skeleton";

/**
 * Settings → My account: what is the person's own, not the team's, so every role has it. `digest`: the digest flag is on.
 * `problemNotices`: they manage connections, so the bell tells them about failing ones.
 */
export function AccountTab({ workspaceId, digest, problemNotices }: { workspaceId: string; digest: boolean; problemNotices: boolean }) {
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
        <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm pointer-coarse:min-h-11">
          <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={saved[field]} aria-busy={saving} onChange={(e) => void save(e.target.checked)} />
          {label}
        </label>
        {failed ? <p role="alert" className="mt-1 text-sm text-destructive">We couldn’t save that. Try again in a moment.</p> : null}
      </div>
    </Reveal>
  );
}
