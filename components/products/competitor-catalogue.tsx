"use client";

import { useCallback, type ReactNode } from "react";
import { Package } from "lucide-react";
import { competitorProducts, stockLabel, type CompetitorProduct, type PageQuery } from "@/components/products/api";
import { ProductCell, ProductTable } from "@/components/products/product-table";
import { price } from "@/components/products/products-board";
import { CATALOGUE, CatalogueHead, CatalogueRows, CatalogueSkeleton } from "@/components/products/products-skeletons";
import { SimilarButton } from "@/components/products/similar";
import { Thumb } from "@/components/products/thumb";
import { useProductTable } from "@/components/products/use-product-table";
import { LoadError } from "@/components/settings/shared";
import { EmptyState } from "@/components/ui/empty-state";
import { PageSection } from "@/components/ui/page-section";
import { timeAgo } from "@/lib/time";

/** What a competitor sells, as the Products page shows the brand's own catalogue: to read only. `base`: …/competitors/:id; `link`: to their site. */
export function CompetitorCatalogue({ base, site, link }: { base: string; site: string; link: ReactNode }) {
  const table = useProductTable(base, useCallback((at: PageQuery) => competitorProducts(base, at), [base]));
  const { data, failed } = table;
  if (data?.total === 0 && !failed) return <EmptyState icon={Package} title="No products yet" description={`No products read yet from ${site}.`} />;
  return (
    <PageSection {...CATALOGUE} actions={link && <span className="text-sm text-muted-foreground">{link}</span>}>
      {data ? (
        <ProductTable
          table={table}
          all={data.total}
          searchHint="Search by name"
          head={(busy) => <CatalogueHead theirs busy={busy} />}
          loading={<CatalogueRows theirs />}
          row={(p) => <Row key={p.id} p={p} base={base} />}
        />
      ) : failed ? (
        <LoadError message={failed} onRetry={table.retry} />
      ) : (
        <CatalogueSkeleton theirs />
      )}
    </PageSection>
  );
}

function Row({ p, base }: { p: CompetitorProduct; base: string }) {
  const similar = (className: string) => (p.similar ? <SimilarButton theirs title={p.title} href={`${base}/products/${encodeURIComponent(p.id)}`} className={className} /> : null);
  const off = p.price && p.oldPrice ? Math.round((1 - Number(p.price) / Number(p.oldPrice)) * 100) : 0;
  return (
    <tr>
      <td className="min-w-60 px-3 lg:min-w-44 py-2 sm:px-5">
        <ProductCell title={p.title} url={p.url} picture={<Thumb url={p.imageUrl} />} facts={[p.category, p.versions > 1 ? `${p.versions} versions` : null]}>
          {similar("mt-1.5 sm:hidden")}
        </ProductCell>
      </td>
      <td className="px-3 py-2 sm:px-5 text-right whitespace-nowrap tabular-nums">
        <p>
          {p.price && p.versions > 1 && !p.onePrice ? <span className="text-xs text-muted-foreground">From </span> : null}
          {price(p)}
        </p>
        {p.oldPrice ? (
          <p className="text-xs text-muted-foreground">
            <span className="sr-only">Before: </span>
            <s>{price({ price: p.oldPrice, currency: p.currency })}</s>
            {off > 0 ? ` -${off}%` : null}
          </p>
        ) : null}
      </td>
      <td className="px-3 py-2 sm:px-5 whitespace-nowrap">{p.inStock === null ? <span className="text-muted-foreground">Not given</span> : stockLabel({ inStock: p.inStock, stockQuantity: null })}</td>
      <td className="px-3 py-2 sm:px-5 whitespace-nowrap text-muted-foreground">{timeAgo(p.lastReadAt)}</td>
      <td className="px-3 py-2 sm:px-5 text-right">{similar("max-sm:hidden")}</td>
    </tr>
  );
}
