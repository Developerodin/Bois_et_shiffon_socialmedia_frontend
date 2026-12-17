"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Strip } from "@/components/data/report-bars";
import { PHOTO_GRID } from "@/components/library/library-skeleton";
import { Badge, Control, Line } from "@/components/settings/settings-skeletons";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { navFor } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { ProductSetup } from "./product-setup";
import { DEFAULT_PRODUCT, generateBlocker } from "./shoot";
import { ROWS } from "@/components/ui/skeleton-rows";

/** What the photoshoot pages show while they load, for the routes and each part's own load alike. */

/** The words and shapes known before the data, shared with the pages. */
export const KINDS = [
  { value: "product", label: "Product" },
  { value: "fashion", label: "Fashion" },
] as const;
export const STUDIO_COLUMNS = "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]";
export const THIS_SHOOT = { id: "this-shoot", title: "This shoot" };
export const THIS_SHOOT_EMPTY = "Your photos appear here after you generate.";
export const CARD = "rounded-card border border-card-line bg-card px-5 py-4";
export const DETAIL_COLUMNS = "grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]";
export const VARIATION_NOTE = "Runs the same setup again and is charged again.";

export function BackLink() {
  return (
    <Link
      href="/photoshoot"
      className="inline-flex items-center gap-1 self-start rounded-full text-sm text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to photoshoots
    </Link>
  );
}

export const PastShootsLoading = () => (
  <PageSection id="past" title="Past photoshoots" actions={<Strip words={["All", "Product", "Fashion"]} />}>
    <LoadingArea label="Loading photoshoots" className={PHOTO_GRID}>
      {[...ROWS, 3].map((i) => (
        <div key={i}>
          <Bar className="aspect-[4/5] h-auto w-full rounded-xl" />
          <div className="flex flex-col items-start gap-1 px-1 pt-2">
            <Line w="w-28" />
            <Line w="w-16" h="h-4" />
            <Badge />
          </div>
        </div>
      ))}
    </LoadingArea>
  </PageSection>
);

/** The studio as it opens. Nothing in its setup is read from the server, so it is the real one, not usable yet. */
function StudioLoading() {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={navFor("/photoshoot").title} />
      <div inert className="flex flex-col gap-5">
        <SegmentedRadios label="Kind of photoshoot" name="shoot-kind" value="product" onChange={() => {}} options={KINDS} />
        <div className={STUDIO_COLUMNS}>
          <PageSection id="setup" title="Setup">
            <div className="flex flex-col gap-6">
              <ProductSetup workspaceId="" brandId="" canUpload={false} value={DEFAULT_PRODUCT} onChange={() => {}} />
              <div className="flex flex-col items-start gap-2">
                <Button disabled>Generate photoshoot</Button>
                <p className="text-sm text-muted-foreground">{generateBlocker("product", DEFAULT_PRODUCT)}</p>
              </div>
            </div>
          </PageSection>
          <PageSection {...THIS_SHOOT} description={THIS_SHOOT_EMPTY} />
        </div>
      </div>
      <PastShootsLoading />
    </div>
  );
}

/** One finished shoot, under its Back link. `create`: the viewer may run a variation; the route takes it as yes. */
export function ShootSkeleton({ create = true }: { create?: boolean }) {
  return (
    <LoadingArea label="Loading photoshoot" className={DETAIL_COLUMNS}>
      <div className={cn(CARD, "flex flex-col gap-4")}>
        <Bar className="aspect-[4/5] h-auto w-full rounded-xl" />
        <div className="grid grid-cols-4 gap-3">
          {[...ROWS, 3].map((i) => (
            <div key={i} className="border-2 border-transparent"><Bar className="aspect-[4/5] h-auto w-full rounded-xl" /></div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Control className="w-32" w="w-16" />
          <Control className="w-36" w="w-24" />
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <div className={cn(CARD, "flex flex-col gap-3")}>
          <p className="text-lg font-semibold">Shoot details</p>
          <div className="flex flex-col gap-2">
            {[...ROWS, 3].map((i) => (
              <div key={i} className="flex flex-col gap-0.5">
                <Line w="w-20" />
                <Line w={i % 2 ? "w-40" : "w-28"} />
              </div>
            ))}
          </div>
        </div>
        {create ? (
          <div className="flex flex-col items-start gap-2">
            <Control className="w-40" w="w-28" />
            <p className="text-sm text-muted-foreground">{VARIATION_NOTE}</p>
          </div>
        ) : null}
      </div>
    </LoadingArea>
  );
}

/** The routes': the studio, or one shoot. */
export function PhotoshootLoading({ one }: { one: boolean }) {
  if (!one) return <StudioLoading />;
  return (
    <div className="flex flex-col gap-5">
      <BackLink />
      <PageHeader title="Photoshoot" />
      <ShootSkeleton />
    </div>
  );
}
