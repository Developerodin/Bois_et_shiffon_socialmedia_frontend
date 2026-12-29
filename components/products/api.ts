// Client-side contract for the products API (app/api/v1/.../brands/[brandId]/products). Keep in sync with the routes.
import { ApiError, request } from "@/components/settings/api";
import type { CatalogSync, ImportField, ImportPreviewDto, ImportResultDto } from "@/shared";
/** Shared with the server (the chat says the same thing). */
export { stockLabel } from "@/shared";

export type { CatalogSync };

/** IMPORT: from the person's spreadsheet; SITE: read from the website's product pages. */
export type Source = "WEBSITE" | "SHOPIFY" | "SITE" | "MANUAL" | "IMPORT";
/** A list row; the description comes with the single product (`productsApi.get`). */
export type Product = {
  id: string;
  source: Source;
  externalId: string | null;
  sku: string | null;
  title: string;
  url: string | null;
  category: string | null;
  materials: string | null;
  dimensions: string | null;
  certifications: string | null;
  price: string | null;
  compareAtPrice: string | null;
  currency: string | null;
  inStock: boolean | null;
  stockQuantity: number | null;
  stockCheckedAt: string | null;
  imageUrl: string | null;
  updatedAt: string;
  /** Competitors have products like it (the table's page only). */
  similar?: boolean;
};
export type FullProduct = Product & { description: string | null };
/**
 * `running`: a sync is queued or running for the brand. `total`: its active products, whatever the table filters; an
 * older server leaves it out, which says nothing about the catalogue (never read it as 0).
 */
export type CatalogStatus = { total?: number; source: "WEBSITE" | "SHOPIFY" | "SITE" | null; catalogSync: CatalogSync | null; running: boolean };
export type Catalogue = CatalogStatus & { products: Product[] };
/** The page sizes the server accepts (PRODUCT_PAGE_SIZES). */
export const PAGE_SIZES = [20, 50, 100] as const;
export type PageQuery = { page: number; limit: number; q: string; stock: "" | "in" | "out"; category?: string; /** Only those with similar products. */ similar?: "" | "1" };
/**
 * One page of a list of products, the brand's or a competitor's. `categories`: what the category filter offers, whatever
 * is filtered (an older server leaves it out). `withSimilar`: how many have similar products, whatever is filtered.
 */
export type Paged<P> = { products: P[]; pagination: { page: number; limit: number; total: number; totalPages: number }; categories?: string[]; withSimilar?: number };
/** `pagination.page` is the page served, which the server clamps to the last one. */
export type ProductPage = Paged<Product>;
/** A product on a competitor's site, all its sizes and colours in one (GET …/competitors/:id/products). */
export type CompetitorProduct = {
  id: string;
  url: string;
  title: string;
  category: string | null;
  price: string | null;
  oldPrice: string | null;
  currency: string | null;
  inStock: boolean | null;
  imageUrl: string | null;
  versions: number;
  /** Every version is known to cost `price`. */
  onePrice: boolean;
  firstSeenAt: string;
  lastReadAt: string;
  /** The brand has products like it. */
  similar?: boolean;
};
/** `price` is without VAT; `shopPrice` as a competitor's site shows it, VAT included; `from`: the lowest of several. `score`: how alike, in percent. */
export type SimilarItem = { id: string; title: string; url: string | null; imageUrl: string | null; price: string | null; shopPrice: string | null; from: boolean; currency: string | null; score?: number | null };
/** GET …/similar of a product, the brand's or a competitor's: the other side's products like it, by shop, the closest first. */
export type SimilarProducts = { product: SimilarItem; shops: { id: string; name: string; products: SimilarItem[] }[] };
/** `total`: all of the competitor's, whatever the table filters. */
export type CompetitorProductPage = Paged<CompetitorProduct> & { total: number };

const base = (w: string, b: string) => `/api/v1/workspaces/${encodeURIComponent(w)}/brands/${encodeURIComponent(b)}/products`;
/** One product's address. */
export const one = (w: string, b: string, id: string) => `${base(w, b)}/${encodeURIComponent(id)}`;
const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
/** The import form: the file, and the column mapping when there is one (the server guesses it otherwise). */
export function importForm(file: File, mapping?: (ImportField | null)[]) {
  const body = new FormData();
  body.append("file", file);
  if (mapping) body.append("mapping", JSON.stringify(mapping));
  return body;
}

const pageParams = ({ page, limit, q, stock, category, similar }: PageQuery) =>
  new URLSearchParams({ page: String(page), limit: String(limit), ...(q ? { q } : {}), ...(stock ? { stock } : {}), ...(category ? { category } : {}), ...(similar ? { similar } : {}) });
/** One page of a competitor's products; `competitorBase`: …/competitors/:id. A server without the route (404) has none yet. */
export const competitorProducts = (competitorBase: string, at: PageQuery) =>
  request<CompetitorProductPage>(`${competitorBase}/products?${pageParams(at)}`).catch((e: unknown): CompetitorProductPage => {
    if (e instanceof ApiError && e.status === 404) return { products: [], pagination: { page: 1, limit: at.limit, total: 0, totalPages: 1 }, total: 0 };
    throw e;
  });

export const productsApi = {
  /** The whole list, for the campaign dialog's picker only. The table reads `page`. */
  list: (w: string, b: string) => request<Catalogue>(base(w, b)),
  /** A caller with a category filter (`category` given, "" for all) gets its choices too. */
  page: (w: string, b: string, at: PageQuery) => request<ProductPage>(`${base(w, b)}?${pageParams(at)}${at.category === undefined ? "" : "&categories=1"}`),
  /** The sync status and the count, without the products: what the board opens with, and polls while a sync runs. */
  status: (w: string, b: string) => request<CatalogStatus>(`${base(w, b)}?status=1`),
  get: (w: string, b: string, id: string) => request<{ product: FullProduct }>(one(w, b, id)),
  create: (w: string, b: string, body: Record<string, unknown>) => request<{ product: FullProduct }>(base(w, b), json("POST", body)),
  update: (w: string, b: string, id: string, body: Record<string, unknown>) => request<{ product: FullProduct }>(one(w, b, id), json("PATCH", body)),
  remove: (w: string, b: string, id: string) => request<void>(one(w, b, id), { method: "DELETE" }),
  /** `queued: false` when a sync was already queued or running. */
  sync: (w: string, b: string) => request<{ queued: boolean }>(`${base(w, b)}/sync`, { method: "POST" }),
  /** Nothing is written: the columns matched to fields (or `mapping`), the first rows, and what would be skipped. */
  previewImport: (w: string, b: string, file: File, mapping?: (ImportField | null)[], signal?: AbortSignal) =>
    request<ImportPreviewDto>(`${base(w, b)}/import?dryRun=1`, { method: "POST", body: importForm(file, mapping), timeoutMs: 60_000, signal }),
  /** The file is sent again (nothing is kept between the preview and the import). */
  importFile: (w: string, b: string, file: File, mapping: (ImportField | null)[]) =>
    request<ImportResultDto>(`${base(w, b)}/import`, { method: "POST", body: importForm(file, mapping), timeoutMs: 60_000 }),
};

/** A small rendition for list thumbnails: Shopify's CDN resizes on request (feeds store 1200 px); other hosts as is. */
export function thumbUrl(url: string, px: number) {
  try {
    const u = new URL(url);
    if (u.hostname !== "cdn.shopify.com" && !u.pathname.includes("/cdn/shop/")) return url;
    u.searchParams.set("width", String(px));
    return u.toString();
  } catch {
    return url;
  }
}

/** A campaign as GET …/campaigns returns it (server/catalog/campaigns.ts toCampaignDto); `starts`/`ends` are brand wall-clock times. */
export type CampaignKind = "offer" | "campaign" | "priority";
export type Campaign = {
  id: string;
  kind: CampaignKind;
  name: string;
  startsAt: string;
  endsAt: string | null;
  starts: string;
  ends: string | null;
  productIds: string[];
  categories: string[];
  offer: string | null;
  discountPercent: number | null;
  code: string | null;
  /** Posts awaiting approval, approved or scheduled that link it: an edit that narrows it, or withdrawing it, holds them. */
  affectedPosts: { id: string; title: string; status: string; scheduledFor: string | null }[];
};
/** What the form sends: times as `YYYY-MM-DDTHH:mm` in the brand timezone. */
export type CampaignBody = Pick<Campaign, "name" | "productIds" | "categories" | "offer" | "discountPercent" | "code"> & { startsAt: string; endsAt: string | null };

const campaigns = (w: string, b: string) => `/api/v1/workspaces/${encodeURIComponent(w)}/brands/${encodeURIComponent(b)}/campaigns`;
export const campaignsApi = {
  /** `timeZone` null: not set yet (the first save asks for it). */
  list: (w: string, b: string) => request<{ timeZone?: string | null; timeZoneSet?: boolean; campaigns: Campaign[] }>(campaigns(w, b)),
  create: (w: string, b: string, body: CampaignBody) => request<{ campaign: Campaign }>(campaigns(w, b), json("POST", body)),
  update: (w: string, b: string, id: string, body: CampaignBody) => request<{ campaign: Campaign }>(`${campaigns(w, b)}/${encodeURIComponent(id)}`, json("PATCH", body)),
  /** Withdraw (archive); returns the posts it holds. */
  withdraw: (w: string, b: string, id: string) => request<{ campaign: Campaign }>(`${campaigns(w, b)}/${encodeURIComponent(id)}`, { method: "DELETE" }),
};
