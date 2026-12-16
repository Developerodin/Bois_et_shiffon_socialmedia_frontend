import Link from "next/link";
import { StatusBadge } from "@/components/ui/status-badge";
import type { AdminPerson } from "@/shared";
import { AccessMatrix } from "@/components/admin/access";
import { LogTable } from "@/components/admin/log-table";
import { PersonActions } from "@/components/admin/person-actions";
import { accountStatus, Ago, day, Section, Stat, when } from "@/components/admin/ui";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { consoleTitle } from "@/lib/console-title";
import { api, serverFetch } from "@/lib/server-fetch";

export const generateMetadata = consoleTitle("Person · Platform admin");

/** Why an account has no actions. Your own is a platform admin's, so it needs no line of its own. */
const noActions = (u: AdminPerson["user"]) =>
  u.isPlatformAdmin ? "Platform admin accounts, yours included, can’t be changed here."
  : u.status === "INVITED" ? "This person hasn’t accepted the invitation yet, so there is no account to change."
  : "This account can’t be changed.";

/** One person across the platform, and what an admin can do to their account. The Server records the visit in the audit log when it answers the read. */
export default async function AdminPerson({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const p = await serverFetch<AdminPerson>(api`/api/v1/admin/people/${userId}`);
  const audit = p.audit;
  const actions = p.actions ?? []; // missing from a server older than this page

  return (
    <>
      {/* A long e-mail breaks rather than widen the page on a phone. */}
      <div className="[overflow-wrap:anywhere]">
        <PageHeader title={p.user.name ?? p.user.email} crumbs={[{ href: "/admin/people", label: "People" }, { label: p.user.name ? `${p.user.name} · ${p.user.email}` : p.user.email }]}>
          Joined {day(p.user.createdAt)} · this visit is recorded in the audit log.
        </PageHeader>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Account" value={<span className="text-lg">{accountStatus(p.user.status)}</span>} hint={p.user.isPlatformAdmin ? "platform admin" : "not a platform admin"} />
        <Stat label="Workspaces" value={p.workspaces.length.toLocaleString("en")} hint={`${p.workspaces.reduce((n, w) => n + w.projects.length, 0)} project roles`} />
        <Stat label="Last sign-in" value={<span className="text-lg">{p.lastSignIn ? <Ago at={p.lastSignIn} /> : "never recorded"}</span>} hint={`signs in with ${p.user.signIn.join(" or ")}`} />
        <Stat label="Agent runs started" value={p.runsStarted.toLocaleString("en")} />
      </div>

      <PageSection
        id="account"
        title="Account"
        description={!actions.length ? noActions(p.user) : p.user.status === "DISABLED" ? "Suspended: they can’t sign in. Reactivate it before sending a password link." : "They can sign in. Anything you do here is recorded in the platform log, not in their workspaces’ logs."}
        actions={actions.length ? <PersonActions person={p.user} actions={actions} soleOwnerOf={p.soleOwnerOf} /> : undefined}
      >
        {p.reactivationEmailUnsent ? <p className="text-body text-warning-ink">The e-mail saying their account works again hasn’t been sent.</p> : null}
      </PageSection>

      <Section id="workspaces" title="Workspaces and what they can do" description="Their role in each workspace and project, and every permission it gives them there, with the role that grants it.">
        {p.workspaces.length ? (
          <div className="flex flex-col gap-4">
            {p.workspaces.map((w) => (
              <article key={w.id} className="rounded-xl border border-border bg-card">
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
                  <div>
                    <Link href={`/admin/workspaces/${w.id}/people`} prefetch={false} className="font-medium underline-offset-4 hover:underline">
                      {w.name}
                    </Link>
                    <p className="text-xs text-muted-foreground" title={when(w.joinedAt)}>
                      member since {day(w.joinedAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <StatusBadge tone="good">{w.role ?? "no role"}</StatusBadge>
                    {w.projects.map((pr) => (
                      <StatusBadge key={pr.id}>{`${pr.name}: ${pr.role}`}</StatusBadge>
                    ))}
                  </div>
                </header>
                <details className="group">
                  <summary className="cursor-pointer list-none px-4 py-2.5 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="group-open:hidden">Show their {w.permissions.length} workspace permissions{w.projects.length ? ` and ${w.projects.length} project role${w.projects.length === 1 ? "" : "s"}` : ""}</span>
                    <span className="hidden group-open:inline">Hide</span>
                  </summary>
                  <div className="border-t border-border">
                    <AccessMatrix columns={[{ key: "ws", label: "Workspace", grants: w.permissions }, ...w.projects.map((pr) => ({ key: pr.id, label: `${pr.name} (extra)`, grants: pr.permissions }))]} />
                  </div>
                </details>
              </article>
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">Not in any workspace.</p>
        )}
      </Section>

      <Section id="activity" title="Their recent actions" description="Their page visits, agent tasks and spend are on their Activity page.">
        <Link href={`/admin/activity/${userId}`} prefetch={false} className="text-sm underline underline-offset-4">
          See their activity
        </Link>
        <LogTable kind="audit" rows={audit} fx={null} platform />
      </Section>
    </>
  );
}
