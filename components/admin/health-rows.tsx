import { HEALTH_KEYS, type AdminHealth, type HealthKey, type HealthStatus } from "@/shared";
import { Ago } from "@/components/admin/ui";
import { Notice } from "@/components/ui/notice";
import { StatusBadge } from "@/components/ui/status-badge";
import { serverRead } from "@/lib/server-fetch";
import type { Tone } from "@/lib/status";
import { cn } from "@/lib/utils";

const NAME: Record<HealthKey, string> = { database: "API & database", ai: "AI services", jobs: "Background jobs", email: "E-mail", storage: "Storage", setup: "Setup" };
const STATUS: Record<HealthStatus, { tone: Tone; label: string }> = {
  ok: { tone: "good", label: "Healthy" },
  warn: { tone: "warn", label: "Warning" },
  down: { tone: "bad", label: "Down" },
  unknown: { tone: "muted", label: "Unknown" },
};

const LIST = "-mt-3 divide-y divide-border";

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
    <div className="flex flex-col gap-3">
      <ul className={LIST}>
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

/** The same rows and line as above without their words, so the card keeps its height when they arrive. */
export function HealthSkeleton() {
  const block = "rounded-badge bg-border motion-safe:animate-pulse";
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">Checking…</span>
      <ul aria-hidden="true" className={LIST}>
        {HEALTH_KEYS.map((key) => (
          <li key={key} className="flex flex-col gap-1 py-3">
            <div className="flex h-5.5 items-center justify-between gap-3">
              <span className={cn(block, "h-4 w-28")} />
              <span className={cn(block, "h-5.5 w-16")} />
            </div>
            <div className="flex h-4.5 items-center">
              <span className={cn(block, "h-3 w-40")} />
            </div>
          </li>
        ))}
      </ul>
      <div className="h-4.5" />
    </div>
  );
}
