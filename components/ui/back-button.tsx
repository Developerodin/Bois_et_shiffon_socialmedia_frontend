import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The way back from a page of its own: one outline button, the same on every page. */
export function BackButton({ href, label, className }: { href: string; label: string; className?: string }) {
  return (
    <Link href={href} className={cn(buttonVariants({ variant: "outline" }), "w-fit", className)}>
      <ArrowLeft aria-hidden />
      {label}
    </Link>
  );
}
