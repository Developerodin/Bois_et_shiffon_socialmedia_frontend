import { HealthBars } from "@/components/admin/admin-skeletons";
import { HEALTH_LIST } from "@/components/admin/page-words";
import { type AdminHealth, type HealthKey, type HealthStatus } from "@/shared";
import { Ago } from "@/components/admin/ui";
import { Notice } from "@/components/ui/notice";
import { StatusBadge } from "@/components/ui/status-badge";
import { LoadingArea } from "@/components/ui/skeleton";
import { serverRead } from "@/lib/server-fetch";
import type { Tone } from "@/lib/status";

const NAME: Record<HealthKey, string> = { database: "API & database", ai: "AI services", jobs: "Background jobs", email: "E-mail", storage: "Storage", setup: "Setup" };
const STATUS: Record<HealthStatus, { tone: Tone; label: string }> = {
  ok: { tone: "good", label: "Healthy" },
  warn: { tone: "warn", label: "Warning" },
  down: { tone: "bad", label: "Down" },
  unknown: { tone: "muted", label: "Unknown" },
};

/** The platform's checks. Rendered inside its own Suspense: a slow check never holds up the page. */
export async function HealthRows() {
  const res = await serverRead<AdminHealth>("/api/v1/admin/health");
  if (!res.ok) {
    return res.status === 404 ? (
      <Notice>Not available yet: the server is older than this page and has no health checks.</Notice>
    ) : (
      <Notice tone="error">Couldn&rsquo;t load the health checks. Reload the page to try again.</Notice>
    );
  }
  const oldest = res.data.rows.map((r) => r.checkedAt).sort()[0];
  return (
    <div className="skeleton-reveal flex flex-col gap-3">
      <ul className={HEALTH_LIST}>
        {res.data.rows.map((r) => {
          const s = STATUS[r.status] ?? STATUS.unknown; // a status newer than this page
          return (
            <li key={r.key} className="flex flex-col gap-1 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-label-strong">{NAME[r.key] ?? r.key}</span>
                <StatusBadge tone={s.tone}>{s.label}</StatusBadge>
              </div>
              <p className="break-words text-meta text-muted-foreground">{r.detail}</p>
            </li>
          );
        })}
      </ul>
      <p className="text-meta text-muted-foreground">
        Checked <Ago at={oldest} />
      </p>
    </div>
  );
}

/** The same rows and line as above without their words. */
export const HealthSkeleton = () => <LoadingArea label="Checking…"><HealthBars /></LoadingArea>;
