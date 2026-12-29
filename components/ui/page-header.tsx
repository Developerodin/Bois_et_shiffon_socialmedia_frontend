import Link from "next/link";
import type { ReactNode } from "react";

function Crumbs({ items }: { items: { href?: string; label: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
      {items.map((it, i) => (
        <span key={it.label}>
          {i ? " / " : ""}
          {it.href ? (
            <Link href={it.href} className="underline-offset-4 hover:underline">
              {it.label}
            </Link>
          ) : (
            <span className="text-foreground">{it.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

/**
 * Page header: crumbs or eyebrow and the page's actions. The title and its line of context are not shown (owner,
 * 2026-11-27: the sidebar already names the page); the title stays as the page's one h1 for screen readers.
 * `show` puts both on the page, the context line from `children`: agent pages, Business context and Connections only
 * (owner, 2026-12-14), and the Weekly digest (2026-12-29). Without it `children` isn't rendered.
 */
export function PageHeader({ eyebrow, title, crumbs, actions, show = false, children }: { eyebrow?: string; title: string; children?: ReactNode; crumbs?: { href?: string; label: string }[]; actions?: ReactNode; show?: boolean }) {
  const lead = crumbs ? <Crumbs items={crumbs} /> : eyebrow ? <p className="text-xs text-primary">{eyebrow}</p> : null;
  if (!show && !lead && !actions) return <h1 className="sr-only">{title}</h1>;
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-2">
        {lead}
        <h1 className={show ? "text-page text-foreground" : "sr-only"}>{title}</h1>
        {show && children ? <div className="text-body text-muted-foreground">{children}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}
