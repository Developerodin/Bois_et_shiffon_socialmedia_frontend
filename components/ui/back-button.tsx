import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props = { label: string; className?: string } & (
  | { href: string; onClick?: never }
  | { href?: never; onClick?: () => void }
);

/**
 * The one "Back to …" at the top of a page or panel. `href` goes to a page; `onClick` leaves a view inside one. With
 * neither it is a picture of itself, for a loading placeholder that is hidden from screen readers.
 */
export function BackButton({ href, onClick, label, className }: Props) {
  const look = cn(buttonVariants({ variant: "outline" }), "w-fit", className);
  const face = <><ArrowLeft aria-hidden="true" />{label}</>;
  if (href !== undefined) return <Link href={href} className={look}>{face}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={look}>{face}</button>;
  return <span className={look}>{face}</span>;
}
