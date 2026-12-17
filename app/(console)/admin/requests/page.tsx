import Link from "next/link";
import { Inbox } from "lucide-react";
import { REQUEST_VIEWS } from "@/components/admin/page-words";
import { RequestActions } from "@/components/admin/request-actions";
import { accountStatus, Ago, Segmented, withQuery } from "@/components/admin/ui";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import { consoleTitle } from "@/lib/console-title";
import { serverFetch } from "@/lib/server-fetch";
import { ADMIN_PAGE_SIZE, type AdminRequests } from "@/shared";

export const generateMetadata = consoleTitle("Requests · Platform admin");

const PATH = "/admin/requests";
const link = "font-medium underline-offset-4 hover:underline";

/** The problems customers reported, in their own words. The server records the reading when it answers. */
export default async function AdminRequestsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  const q = await searchParams;
  const p = await serverFetch<AdminRequests>(withQuery("/api/v1/admin/requests", {}, { status: q.status, page: q.page }));
  const open = p.status === "open";
  const current = { status: open ? undefined : p.status };

  return (
    <>
      <PageHeader eyebrow="Platform admin" title="Requests" />
      <Segmented label="Requests shown" value={p.status} options={REQUEST_VIEWS} href={(v) => withQuery(PATH, {}, { status: v === "open" ? undefined : v })} />
      {p.rows.length ? (
        <ul className="flex flex-col gap-4">
          {p.rows.map((r) => (
            <li key={r.id}>
              {/* A long e-mail or path breaks rather than widen the page on a phone. */}
              <article aria-labelledby={`request-${r.id}`} className="flex flex-col gap-4 rounded-card border border-card-line bg-card px-5 py-4 [overflow-wrap:anywhere]">
                <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
                  <div className="min-w-0">
                    <h2 id={`request-${r.id}`} className="flex flex-wrap items-center gap-2 text-sm">
                      <Link href={`/admin/people/${r.person.id}`} prefetch={false} className={link}>{r.person.name ?? r.person.email}</Link>
                      {r.person.status === "DISABLED" ? <StatusBadge tone="bad">{accountStatus(r.person.status)}</StatusBadge> : null}
                    </h2>
                    {r.person.name ? <p className="text-xs text-muted-foreground">{r.person.email}</p> : null}
                  </div>
                  <p className="text-xs text-muted-foreground"><Ago at={r.createdAt} /></p>
                </header>
                {r.workspace || r.page ? (
                  <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
                    {r.workspace ? (
                      <div className="flex min-w-0 gap-1.5">
                        <dt className="text-muted-foreground">Workspace</dt>
                        <dd className="min-w-0"><Link href={`/admin/workspaces/${r.workspace.id}`} prefetch={false} className={link}>{r.workspace.name}</Link></dd>
                      </div>
                    ) : null}
                    {r.page ? (
                      <div className="flex min-w-0 gap-1.5">
                        <dt className="text-muted-foreground">Page</dt>
                        <dd className="min-w-0 font-mono">{r.page}</dd>
                      </div>
                    ) : null}
                  </dl>
                ) : null}
                {/* Their text as it is: no HTML, no Markdown, no links. */}
                <p dir="auto" className="max-w-prose text-sm whitespace-pre-wrap break-words">{r.message}</p>
                {open ? (
                  <RequestActions request={{ id: r.id, person: r.person, canReactivate: r.canReactivate }} />
                ) : (
                  <p className="text-xs text-muted-foreground">Resolved <Ago at={r.resolvedAt} />{r.resolvedBy ? ` by ${r.resolvedBy}` : null}</p>
                )}
              </article>
            </li>
          ))}
        </ul>
      ) : p.page > 1 ? (
        <p className="text-sm text-muted-foreground">
          No requests on this page. <Link href={withQuery(PATH, current, {})} className="underline underline-offset-4">Go to page 1</Link>
        </p>
      ) : open ? (
        <EmptyState icon={Inbox} title="No open requests." description="When a customer reports a problem, it shows here." />
      ) : (
        <p className="text-sm text-muted-foreground">No resolved requests.</p>
      )}
      <Pagination label="Pages of requests" page={p.page} totalPages={p.pages} total={p.total} pageSize={ADMIN_PAGE_SIZE} shown={p.rows.length} link={withQuery(PATH, current, {})} />
    </>
  );
}
