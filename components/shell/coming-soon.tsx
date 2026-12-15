import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { SHELL_STROKE } from "@/components/shell/icon";
import { EmptyState } from "@/components/ui/empty-state";

type Props = {
  icon: LucideIcon;
  title: string;
  description: string;
  backHref?: string;
  backLabel?: string;
};

/** "Back to …" above a page that has nothing else to go to. */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 w-fit items-center gap-2 rounded-xl text-sm font-medium text-link underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft className="size-4" strokeWidth={SHELL_STROKE} aria-hidden="true" />
      {label}
    </Link>
  );
}

export function ComingSoon({ icon, title, description, backHref, backLabel }: Props) {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      {backHref ? (
        <BackLink href={backHref} label={backLabel ?? "Back"} />
      ) : null}
      <EmptyState
        size="hero"
        icon={icon}
        headingLevel="h1"
        title={title}
        description={description}
      />
    </div>
  );
}
