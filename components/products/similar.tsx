"use client";

import { useCallback, useState } from "react";
import { Package, ScanSearch } from "lucide-react";
import { thumbUrl, type SimilarItem, type SimilarProducts } from "@/components/products/api";
import { price } from "@/components/products/products-board";
import { LoadError, useLoad } from "@/components/settings/shared";
import { request } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { safeHttpUrl } from "@/shared";

/**
 * A row's Similar button and the panel it opens. `href`: the product's own address in the API; `theirs`: it is a
 * competitor's, so the panel shows ours. `className`: a row has two, under the name on a phone (its last column is out of
 * sight there) and at the row's end from sm up.
 */
export function SimilarButton({ href, title, theirs = false, className }: { href: string; title: string; theirs?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button size="sm" variant="outline" aria-label={`Similar to ${title}`} className={className}>
          <ScanSearch aria-hidden="true" />
          {/* With the chat docked, a 1280 px screen has less room for the table than a 1024 px one. */}
          <span className="xl:max-2xl:hidden">Similar</span>
        </Button>
      </SheetTrigger>
      <SheetContent className="flex w-full flex-col gap-4 pb-0 sm:max-w-md">
        <SheetHeader className="pr-8 text-left">
          <SheetTitle>{theirs ? "Similar in our shop" : "Similar at competitors"}</SheetTitle>
          <SheetDescription>Prices without VAT, closest first.</SheetDescription>
        </SheetHeader>
        {/* Only this part scrolls, so Close stays in reach. */}
        <div className="-mx-6 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-6"><Matches href={href} /></div>
      </SheetContent>
    </Sheet>
  );
}

function Matches({ href }: { href: string }) {
  const { state, reload } = useLoad(useCallback(() => request<SimilarProducts>(`${href}/similar`), [href]));
  if (state.kind === "loading")
    return (
      <LoadingArea label="Loading similar products" className="flex flex-col gap-2">
        {Array.from({ length: 5 }, (_, i) => <Bar key={i} className="h-24 w-full rounded-inset" />)}
      </LoadingArea>
    );
  if (state.kind !== "ready") return <LoadError message={state.kind === "error" ? state.message : "Your role doesn't include access to this business."} onRetry={reload} />;
  const { product, shops } = state.data;
  return (
    <>
      <div className="border-b border-border pb-4"><Item p={product} /></div>
      {shops.length === 0 ? <p className="text-sm text-muted-foreground">No similar product found.</p> : null}
      {shops.map((s) => (
        <section key={s.id} aria-label={s.name} className="flex flex-col gap-2">
          <h3 className="text-sm font-medium text-muted-foreground">{s.name}</h3>
          <ul className="flex flex-col gap-2">
            {s.products.map((p) => <li key={p.id} className="rounded-inset border border-border bg-card p-2.5"><Item p={p} than={product} /></li>)}
          </ul>
        </section>
      ))}
    </>
  );
}

/** "(lot de 2)", "(x2)", "(3 pièces)", "+ 6 chaises", "la paire": what the price is for, so one chair isn't compared with two. */
const setOf = (title: string) => {
  const found = /\b(?:lot|set) (?:de )?(\d+)|\(x ?(\d+)\)|\b(\d+) pi[eè]ces|\+ ?(\d+) \p{L}|\bla (paire)\b/iu.exec(title)?.slice(1).find(Boolean);
  return found?.toLowerCase() === "paire" ? 2 : Number(found ?? 1);
};

/** `than`: the product the panel is about, to say how much this one's price differs. */
function Item({ p, than }: { p: SimilarItem; than?: SimilarItem }) {
  const link = safeHttpUrl(p.url);
  const picture = p.imageUrl ? safeHttpUrl(p.imageUrl) : null;
  const more = than?.price && p.price && than.currency === p.currency && !than.from && !p.from && setOf(than.title) === setOf(p.title) ? Math.round(Number(p.price) - Number(than.price)) : null;
  return (
    <div className="flex items-center gap-3">
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element -- shop pictures on any host; next/image needs each host allowed
        <img src={thumbUrl(picture.href, 192)} alt="" width={80} height={80} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="size-20 shrink-0 rounded-md bg-muted object-cover" />
      ) : (
        <span aria-hidden="true" className="flex size-20 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"><Package className="size-5" /></span>
      )}
      <div className="min-w-0 flex-1 text-sm">
        {link ? (
          <a href={link.href} target="_blank" rel="noopener noreferrer" className="line-clamp-2 font-medium text-foreground hover:underline">{p.title}</a>
        ) : (
          <p className="line-clamp-2 font-medium text-foreground">{p.title}</p>
        )}
        <p className="mt-1 tabular-nums">
          <span className="font-medium">{p.from ? <span className="text-xs font-normal text-muted-foreground">From </span> : null}{price(p)}</span>
          {more !== null ? (
            <span className={cn("ml-2 text-xs", more ? "text-foreground" : "text-muted-foreground")}>
              {more ? `${price({ price: String(Math.abs(more)), currency: p.currency }).replace(/[.,]00(?!\d)/, "")} ${more > 0 ? "more" : "less"}` : "Same price"}
            </span>
          ) : null}
        </p>
        <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground tabular-nums">
          {p.shopPrice ? <p>{p.from ? "From " : null}{price({ price: p.shopPrice, currency: p.currency })} in the shop, incl. VAT</p> : null}
          {p.score != null ? <p className="ml-auto font-medium text-foreground">{p.score}% similar</p> : null}
        </div>
      </div>
    </div>
  );
}
