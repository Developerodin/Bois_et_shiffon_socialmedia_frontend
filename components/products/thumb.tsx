import { Package } from "lucide-react";
import { thumbUrl } from "@/components/products/api";
import { safeHttpUrl } from "@/shared";

/**
 * A catalogue product's small picture, or a package icon when it has none or its URL isn't http(s). Shopify's CDN
 * resizes (thumbUrl); other hosts send the full image and see the browser fetch it (no referrer sent).
 * ponytail: no image proxy; a resize route on our side is the upgrade if feed images get heavy or must stay private.
 */
export function Thumb({ url }: { url: string | null }) {
  const safe = url ? safeHttpUrl(url) : null;
  return safe ? (
    // eslint-disable-next-line @next/next/no-img-element -- feed images on any host; next/image needs each host allowed
    <img src={thumbUrl(safe.href, 64)} alt="" width={32} height={32} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="size-8 shrink-0 rounded-md bg-muted object-cover" />
  ) : (
    <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
      <Package className="size-4" />
    </span>
  );
}
