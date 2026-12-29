"use client";

import { useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { setActiveContext } from "@/components/context/api";
import { useFeatureOn } from "@/components/shell/features";
import { toast } from "@/components/ui/toast";
import { NAV } from "@/lib/nav";

type Props = { workspaceId: string; brandId: string; active: boolean; href: string; label: string; about: string };

/**
 * A matter's link. The pages show the business that is open (`active`), so a link about another one switches to it
 * first, as the bell does; opened in a new tab it shows the business that is open. Nothing where the page's flag is off.
 */
export function DigestLink({ workspaceId, brandId, active, href, label, about }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const flag = NAV.find((e) => e.href === href.split("?")[0] && e.group === "page")?.feature;
  const on = useFeatureOn(flag ?? "");
  if (flag && !on) return null;
  const open = async (e: MouseEvent) => {
    if (active || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await setActiveContext({ workspaceId, brandId });
    } catch {
      setBusy(false);
      return toast({ title: "Couldn't switch business", detail: "Try again.", tone: "warning" });
    }
    router.push(href);
    router.refresh();
  };
  return (
    <Link href={href} onClick={open} aria-label={`${label}: ${about}`} aria-busy={busy || undefined} className="inline-flex shrink-0 items-center gap-1 self-start rounded-sm text-sm font-medium whitespace-nowrap text-link underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 @min-[40rem]/digest:self-center">
      {label}
      <ArrowRight className="size-3.5" aria-hidden="true" />
    </Link>
  );
}
