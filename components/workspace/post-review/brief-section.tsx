"use client";

import type { ReactNode } from "react";
import { isHandReel } from "@/lib/agent-workflow";
import { ProductCards, type ProductCardData } from "@/components/workspace/post-review/product-cards";
import { CONTENT_GOAL_LABELS } from "@/shared";

/** The brief fields the post view reads (the workflow's Brief writer, or "written by hand" in New post). */
export type Brief = { goal?: string; audience?: string; keyMessage?: string; products?: string[]; cta?: string; visual?: string; questions?: string[]; angle?: string; written?: boolean; alsoFacebook?: boolean };

export function BriefRows({ rows, questions }: { rows: readonly (readonly [string, string | undefined])[]; questions?: string[] }) {
  return (
    <dl className="mt-3 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[8rem_1fr]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
      {questions?.length ? (
        <div className="contents">
          <dt className="text-muted-foreground">Questions</dt>
          <dd>
            <ul className="list-disc pl-4">{questions.map((q) => <li key={q}>{q}</li>)}</ul>
          </dd>
        </div>
      ) : null}
    </dl>
  );
}

/**
 * The brief's open rows. The Products row names the brief's products, or says none were named; when the post's draft
 * links products (the cards above, the source of a post's products since PR-5) the row is left out, so it never says
 * "None named" under the post's own product cards (N2).
 */
export function briefRows(brief: Brief, hasCards: boolean): [string, string | undefined][] {
  const rows: [string, string | undefined][] = [["Goal", brief.goal], ["Audience", brief.audience], ["Message", brief.keyMessage]];
  if (!hasCards) rows.push(["Products", brief.products?.length ? brief.products.join(", ") : "None named (team to choose)"]);
  return rows;
}

/**
 * The post's products (cards from the post view, when it has arrived) and its brief: goal, audience, message and products
 * open; ask, visual and questions under "More". `issues`: the product gate's, shown on their card. `facebookReel`: where
 * Facebook Reels are on, what stands in place of the line on a reel meant for Facebook too (its button).
 */
export function BriefSection({ brief, products = [], issues, facebookReel }: { facebookReel?: ReactNode; brief: Brief; products?: readonly ProductCardData[]; issues?: readonly { productId?: string; message: string; refuses: boolean }[] }) {
  return (
    <section aria-labelledby="brief-h" className="border-t border-border pt-5">
      <h2 id="brief-h" data-review tabIndex={-1} className="text-sm font-semibold focus-visible:outline-none">{products.length ? "Product and brief" : "Brief"}</h2>
      {products.length > 0 && <div className="mt-3"><ProductCards products={products} issues={issues} /></div>}
      {brief.keyMessage ? (
        <>
          <BriefRows rows={briefRows(brief, products.length > 0)} />
          {/* The rest of the brief, one click away; nothing is dropped. */}
          {Boolean(brief.cta || brief.visual || brief.questions?.length) && (
            <details className="mt-3 text-sm">
              <summary className="flex min-h-11 w-fit cursor-pointer items-center rounded-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">More from the brief</summary>
              <BriefRows rows={[["Ask", brief.cta], ["Visual", brief.visual]]} questions={brief.questions} />
            </details>
          )}
        </>
      ) : brief.written ? (
        <p className="mt-2 text-sm text-muted-foreground">None: written by hand in New post.</p>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">Angle: {(CONTENT_GOAL_LABELS as Record<string, string>)[brief.angle ?? ""] ?? (brief.angle?.trim().replace(/[.\s]+$/, "") || "-")}. {isHandReel({ brief }) ? "No brief: you write and film this reel." : <>The Brief writer hasn&rsquo;t written the brief yet.</>}</p>
      )}
      {facebookReel ?? (brief.alsoFacebook && <p className="mt-2 text-sm">Also for Facebook: it isn&rsquo;t published there yet, as Facebook Reels are coming.</p>)}
    </section>
  );
}
