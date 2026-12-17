import type { LucideIcon } from "lucide-react";
import { BackButton } from "@/components/ui/back-button";
import { EmptyState } from "@/components/ui/empty-state";

type Props = {
  icon: LucideIcon;
  title: string;
  description: string;
  backHref?: string;
  backLabel?: string;
};

export function ComingSoon({ icon, title, description, backHref, backLabel }: Props) {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      {backHref ? (
        <BackButton href={backHref} label={backLabel ?? "Back"} />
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
