import { Package } from "lucide-react";
import { thumbUrl } from "@/components/products/api";

/** A catalogue product's small picture through the image proxy (thumbUrl), or a package icon when it has none. */
export function Thumb({ url }: { url: string | null }) {
  return url ? (
    <img src={thumbUrl(url, 64)} alt="" loading="lazy" className="size-8 shrink-0 rounded-md bg-muted object-cover" />
  ) : (
    <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
      <Package className="size-4" />
    </span>
  );
}
