import { ADMIN_PAGE_SIZE, type AdminLogsResponse } from "@/shared";
import { ActivityPickers } from "@/components/admin/activity-pickers";
import { LogTable } from "@/components/admin/log-table";
import { LOG_KEPT, LOG_KINDS, TEST_RUNS } from "@/components/admin/page-words";
import { CursorPager, fxOf, period as periodOf, PERIODS, Segmented, withQuery } from "@/components/admin/ui";
import { serverFetch } from "@/lib/server-fetch";

/**
 * One log at a time, filterable and paged, for the platform (no workspaceId) or one workspace, over a period
 * (`?days=`). On the platform page, `?ws=` and `?who=` (part of a name or email) narrow every log to a workspace and
 * the people matching. E-mails belong to no workspace, so that log is on the platform page only and drops `?ws=`; jobs
 * have no person, so theirs drops `?who=`.
 */
export async function LogsView({ path, query, workspaceId }: { path: string; query: { log?: string; status?: string; tests?: string; days?: string; before?: string; ws?: string; who?: string }; workspaceId?: string }) {
  const l = await serverFetch<AdminLogsResponse>(withQuery("/api/v1/admin/logs", {}, { ...query, workspaceId }));
  const { kind, filters } = l;
  const shown = LOG_KINDS.find((k) => k.value === kind)!;
  const status = l.status ?? undefined;
  const fx = fxOf(l.usdInr);
  const options = l.workspaces && { workspaces: l.workspaces };
  const tests = !workspaceId && kind === "calls" && query.tests === "1";
  const { value: days, param, span } = periodOf(query.days);
  const before = query.before;
  const ws = workspaceId ? undefined : query.ws || undefined;
  const who = workspaceId ? undefined : query.who?.trim() || undefined;
  const current = { log: kind === "audit" ? undefined : kind, ws, who, days: param, status, tests: tests ? "1" : undefined };

  return (
    <>
      <div className="flex flex-col gap-3">
        <Segmented label="Log" options={workspaceId ? LOG_KINDS.filter((k) => k.value !== "email") : LOG_KINDS} value={kind} href={(v) => withQuery(path, { ws: v === "email" ? undefined : ws, who: v === "jobs" ? undefined : who, days: param }, { log: v === "audit" ? undefined : v })} />
        {options ? <ActivityPickers ws={ws} who={who} options={options} workspace={kind !== "email"} person={kind !== "jobs"} personLabel={kind === "email" ? "Sent to" : undefined} hidden={{ log: current.log, days: param, status, tests: current.tests }} /> : null}
        <p className="max-w-prose text-sm text-muted-foreground">
          {shown.about} {shown.kept ?? LOG_KEPT} {l.total.toLocaleString("en")}
          {l.capped ? "+" : ""} {l.total === 1 ? "entry" : "entries"}, {span}, newest first, {ADMIN_PAGE_SIZE} a page; hover a time for the exact moment (UTC).
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented label="Period" options={PERIODS} value={days} href={(v) => withQuery(path, current, { days: v === "30" ? undefined : v })} />
          <Segmented label="Show" options={[{ value: "", label: "All" }, ...filters]} value={status ?? ""} href={(v) => withQuery(path, current, { status: v || undefined })} />
          {kind === "calls" && !workspaceId ? (
            <Segmented label="Test runs" options={TEST_RUNS} value={tests ? "1" : ""} href={(v) => withQuery(path, current, { tests: v || undefined })} />
          ) : null}
        </div>
      </div>
      <LogTable kind={kind} rows={l.rows} fx={fx} platform={!workspaceId} pick={(id) => withQuery(path, current, { ws: id, before })} />
      <CursorPager newest={before ? withQuery(path, current, {}) : undefined} older={l.next ? withQuery(path, current, { before: l.next }) : undefined} />
    </>
  );
}
