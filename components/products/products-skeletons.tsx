"use client";

import { Control, Field, Line } from "@/components/settings/settings-skeletons";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * What /products shows while it loads: its real cards and known words, with grey bars where its data goes. The route
 * (loading.tsx), the board's list, the campaigns and the table's page draw the same ones, so nothing moves between them.
 */
type May = { canEdit?: boolean };
/** `theirs`: a competitor's products, which have no SKU or actions, and when each was read. */
type Theirs = { theirs?: boolean };

export const CATALOGUE = { id: "catalogue", title: "Catalogue" };
export const CAMPAIGNS = { id: "campaigns", title: "Campaigns and offers", className: "flex flex-col gap-3" };

/** The column heads, stuck to the top as the page scrolls. `busy`: a bar under them pulses while a page loads. */
export const CatalogueHead = ({ canEdit, busy = false, theirs = false }: { canEdit: boolean; busy?: boolean } & Theirs) => (
  <thead className="sticky -top-4 z-10 border-b border-border bg-card text-xs text-muted-foreground sm:-top-6">
    <tr>
      <th scope="col" className="px-3 py-3 sm:px-5 font-medium">Product</th>
      {theirs ? null : <th scope="col" className="hidden px-3 py-3 sm:px-5 font-medium md:table-cell">SKU</th>}
      <th scope="col" className="px-3 py-3 sm:px-5 text-right font-medium">Price</th>
      <th scope="col" className="px-3 py-3 sm:px-5 font-medium">Stock</th>
      {theirs ? <th scope="col" className="px-3 py-3 sm:px-5 font-medium whitespace-nowrap">Last read</th> : null}
      {canEdit ? <th scope="col" className="px-3 py-3 sm:px-5"><span className="sr-only">Actions</span></th> : null}
    </tr>
    {/* It sticks with the heads, so it shows wherever the reader is. */}
    <tr aria-hidden="true">
      <td colSpan={canEdit ? 5 : 4} className="p-0">
        <div className={cn("h-0.5", busy && "animate-pulse bg-primary motion-reduce:animate-none")} />
      </td>
    </tr>
  </thead>
);

/** A page of the table to come. */
export const CatalogueRows = ({ canEdit = true, theirs }: May & Theirs) => (
  <div className="-mx-5 overflow-hidden">
    <table className="w-full text-left text-sm">
      <CatalogueHead canEdit={canEdit} theirs={theirs} />
      <tbody className="divide-y divide-border">
        {Array.from({ length: 8 }, (_, r) => (
          <tr key={r}>
            <td className="px-3 py-2 sm:px-5"><div className="flex items-center gap-3"><Bar className="size-8 rounded-md" /><Line w={r % 2 ? "w-56" : "w-40"} /></div></td>
            {theirs ? null : <td className="hidden px-3 py-2 sm:px-5 md:table-cell"><Bar className="w-20" /></td>}
            <td className="px-3 py-2 sm:px-5"><Bar className="ml-auto w-14" /></td>
            <td className="px-3 py-2 sm:px-5"><Bar className="w-16" /></td>
            {theirs ? <td className="px-3 py-2 sm:px-5"><Bar className="w-12" /></td> : null}
            {canEdit ? <td className="px-3 py-2 sm:px-5"><div className="flex h-8 items-center justify-end px-3 pointer-coarse:min-h-11"><Bar className="h-2.5 w-6" /></div></td> : null}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const CatalogueSkeleton = ({ canEdit, theirs }: May & Theirs) => (
  <LoadingArea label="Loading products" className="flex flex-col gap-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Field className="w-full sm:max-w-xs" w="w-40" />
      <Field className="w-full sm:w-52" w="w-16" />
      {theirs ? <Field className="w-full sm:w-40" w="w-24" /> : null}
      <div className="ml-auto"><Line w="w-24" /></div>
    </div>
    <CatalogueRows canEdit={canEdit} theirs={theirs} />
  </LoadingArea>
);

/** One row: often there are none or a few, and the catalogue under it moves by the difference. */
export const CampaignsSkeleton = ({ canManage = true }: { canManage?: boolean }) => (
  <PageSection {...CAMPAIGNS} description={<Line w="w-56" h="h-[21px]" />} actions={canManage ? <Control className="w-36" w="w-24" /> : null}>
    <LoadingArea label="Loading campaigns" className="-mx-5 flex items-start justify-between gap-3 px-5 py-3">
      <div className="min-w-0 overflow-hidden"><Line w="w-48" /><Line w="w-56" /><Line w="w-32" h="h-4" /></div>
      {canManage ? <div className="flex h-8 shrink-0 items-center gap-6 px-3"><Bar className="h-2.5 w-6" /><Bar className="h-2.5 w-12" /></div> : null}
    </LoadingArea>
  </PageSection>
);

/** The header's "Synced …" and Sync now, there when the catalogue has a source. */
export const SyncBars = ({ canEdit = true }: May) => (
  <>
    <div className="self-center"><Line w="w-28" /></div>
    {canEdit ? <Control className="w-28" w="w-16" /> : null}
  </>
);

/** /products' loading state. The viewer's permissions aren't known yet and are taken as yes. */
export function ProductsLoading() {
  return (
    <div className="flex w-full flex-col gap-5">
      <PageHeader title="Products" actions={<><SyncBars /><Control className="w-28" w="w-16" /><Control className="w-32" w="w-20" /></>} />
      <CampaignsSkeleton />
      <PageSection {...CATALOGUE}><CatalogueSkeleton /></PageSection>
    </div>
  );
}
