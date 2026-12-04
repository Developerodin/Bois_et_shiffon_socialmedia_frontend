"use client";

import { useState } from "react";
import { CircleAlert, ExternalLink, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { safeHttpUrl } from "@/shared";

/** A linked product as the post view sends it (releaseState `products`). */
export type ProductCardData = {
  id: string;
  name: string;
  /** Gone from the catalogue (deleted or archived): named, never dropped. */
  gone: boolean;
  state?: string;
  imageUrl: string | null;
  url: string | null;
  sku: string | null;
  price: string | null;
  currency: string | null;
  inStock: boolean | null;
  stockQuantity?: number | null;
};

const SHOWN = 2;

/** "€499.00", or the bare amount when the currency isn't one Intl knows. */
function money(price: string, currency: string | null) {
  const n = Number(price);
  if (!currency || Number.isNaN(n)) return price;
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(n);
  } catch {
    return `${price} ${currency}`;
  }
}

const stockText = (p: ProductCardData) =>
  p.inStock === true ? (p.stockQuantity != null ? `In stock (${p.stockQuantity})` : "In stock") : p.inStock === false ? "Out of stock" : "Stock unknown";

/** Only an https picture is shown (catalogue rows can be typed by hand), without sending a referrer. */
const httpsImage = (u: string | null) => {
  const h = safeHttpUrl(u)?.href;
  return h?.startsWith("https://") ? h : null;
};

/**
 * The post's products as cards: picture, name, SKU, price, stock and a link out (checked, no referrer). A product
 * gone from the catalogue says so. `issues`: the product gate's issues, each shown on the card it is about. The first
 * two show; the rest (up to 10) behind "Show all".
 */
export function ProductCards({ products, issues = [] }: { products: readonly ProductCardData[]; issues?: readonly { productId?: string; message: string; refuses: boolean }[] }) {
  const [all, setAll] = useState(false);
  if (!products.length) return null;
  const shown = all ? products : products.slice(0, SHOWN);
  return (
    <div className="flex flex-col gap-2">
      <ul aria-label="Products in this post" className="flex flex-col gap-2">
        {shown.map((p) => {
          const img = httpsImage(p.imageUrl);
          const link = safeHttpUrl(p.url);
          const own = issues.filter((i) => i.productId === p.id);
          return (
            <li key={p.id} className="flex gap-3 rounded-lg border border-border p-2 text-sm">
              <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-md bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element -- a catalogue picture on another host */}
                {img && !p.gone ? <img src={img} alt="" width={56} height={56} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="size-14 object-cover" /> : <Package aria-hidden className="size-5 text-muted-foreground" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{p.name}</p>
                {p.gone ? (
                  <p className="text-muted-foreground">No longer in the catalogue</p>
                ) : (
                  <p className="text-muted-foreground">
                    {[p.sku ? `SKU ${p.sku}` : null, p.price ? money(p.price, p.currency) : null, stockText(p)].filter(Boolean).join(" · ")}
                  </p>
                )}
                {own.map((i) => (
                  <p key={i.message} className={i.refuses ? "flex items-start gap-1 text-destructive" : "flex items-start gap-1 text-muted-foreground"}>
                    <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" /> {i.message}
                  </p>
                ))}
              </div>
              {link && !p.gone && (
                <a href={link.href} target="_blank" rel="noopener noreferrer" aria-label={`Open ${p.name}`} className="grid size-11 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <ExternalLink aria-hidden className="size-4" />
                </a>
              )}
            </li>
          );
        })}
      </ul>
      {products.length > SHOWN && (
        <Button size="sm" variant="ghost" className="w-fit" onClick={() => setAll((a) => !a)} aria-expanded={all}>
          {all ? "Show fewer" : `Show all ${products.length}`}
        </Button>
      )}
    </div>
  );
}
