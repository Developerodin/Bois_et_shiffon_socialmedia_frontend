import type { ReactNode } from "react";
import { BrandLogo } from "@/components/brand/brand-logo";

export const LEGAL_UPDATED = "23 November 2026";

/**
 * Where people write about privacy, terms or deletion. Set LEGAL_CONTACT_EMAIL on the deployment; without it the
 * pages point to the contact on the app's Meta listing instead of printing a made-up address.
 */
export function legalContact(): ReactNode {
  const email = process.env.LEGAL_CONTACT_EMAIL?.trim();
  return email ? (
    <a className="underline underline-offset-2" href={`mailto:${email}`}>
      {email}
    </a>
  ) : (
    "the contact email shown on the Bois & Chiffons app listing"
  );
}

/** The shared frame for the public policy pages: logo, title, date, readable text column. No sign-in needed. */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="min-h-dvh bg-background px-4 py-12 text-foreground sm:px-6">
      <article className="mx-auto max-w-2xl space-y-5 text-[15px] leading-relaxed [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-medium [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
        <BrandLogo height={40} />
        <h1 className="font-display text-3xl font-medium tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">Last updated {LEGAL_UPDATED}</p>
        {children}
      </article>
    </main>
  );
}
