"use client";

import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Strip } from "@/components/data/report-bars";
import { Badge, Control, Line } from "@/components/settings/settings-skeletons";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { PreviewFrame } from "@/components/ui/preview-frame";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { navFor } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { STEP_LABELS } from "./labels";
import { BUILT_STEPS } from "./reel";
import { StartCard } from "./start-card";
import { ROWS } from "@/components/ui/skeleton-rows";

/** What the reels pages show while they load, for the routes and each part's own load alike. */

/** The shapes known before the data, shared with the pages. */
export const HOME_COLUMNS = "grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]";
export const TEMPLATE_GRID = "grid grid-cols-2 gap-3";
export const REEL_GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5";
export const REEL_COLUMNS = "grid items-start gap-6 md:grid-cols-[12rem_minmax(0,1fr)] lg:grid-cols-[12rem_minmax(0,1fr)_minmax(0,20rem)]";
export const PREVIEW_PLACE = "min-w-0 focus-visible:outline-none md:col-start-2 lg:col-start-3 lg:row-start-1";

export function BackLink() {
  return (
    <Link
      href="/reels"
      className="inline-flex items-center gap-1 self-start rounded-full text-sm text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to reels
    </Link>
  );
}

/** `create` (here and below): the viewer may make reels; the routes don't know yet and take it as yes. */
export const PresentersLoading = ({ create }: { create: boolean }) => (
  <LoadingArea label="Loading presenters">
    <div className="flex flex-col gap-2">
      {[0, 1].map((i) => (
        <div key={i} className="flex h-8 items-center justify-between gap-3">
          <Bar className="w-24" />
          <Bar className="w-16" />
        </div>
      ))}
    </div>
    {create ? <Control className="h-8 w-36" w="w-24" /> : null}
  </LoadingArea>
);

export const TemplatesLoading = ({ create }: { create: boolean }) => (
  <LoadingArea label="Loading templates" className={TEMPLATE_GRID}>
    {[...ROWS, 3].map((i) => (
      <div key={i} className="flex flex-col gap-2">
        <Bar className="aspect-[4/5] h-auto w-full rounded-xl" />
        <div>
          <Line w="w-24" />
          <Line w="w-28" h="h-4" />
        </div>
        {create ? (
          <>
            <Control className="h-8 w-14" w="w-6" />
            <Control className="h-11 w-full" w="w-28" />
          </>
        ) : null}
      </div>
    ))}
  </LoadingArea>
);

export const YourReelsLoading = () => (
  <PageSection id="your-reels" title="Your reels" actions={<Strip words={["All", "Ready", "Processing"]} />}>
    <LoadingArea label="Loading reels" className={REEL_GRID}>
      {[...ROWS, 3, 4].map((i) => (
        <div key={i}>
          <Bar className="aspect-[9/16] h-auto w-full rounded-xl" />
          <div className="flex flex-col items-start gap-1 px-1 pt-2">
            <Line w="w-28" />
            <Badge />
          </div>
        </div>
      ))}
    </LoadingArea>
  </PageSection>
);

/** The reels home. Its first card is read from nowhere, so it is the real one, not usable yet. */
function HomeLoading() {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={navFor("/reels").title} />
      <div className={HOME_COLUMNS}>
        <div inert>
          <StartCard starters={[]} ideaCount={0} onViewIdeas={() => {}} onStart={() => {}} sending={false} stage={null} draft={null} error={null} />
        </div>
        <div className="flex flex-col gap-6">
          <PageSection id="presenters" title="Presenters"><PresentersLoading create /></PageSection>
          <PageSection id="templates" title="Templates"><TemplatesLoading create /></PageSection>
        </div>
      </div>
      <YourReelsLoading />
    </div>
  );
}

/** One reel, under its Back link: the steps, the step open (`step`, when the link names one) and the preview. */
export function ReelSkeleton({ step }: { step?: string | null }) {
  const named = BUILT_STEPS.find((s) => s === step);
  return (
    <LoadingArea label="Loading reel" className={REEL_COLUMNS}>
      <div>
        <ol className="hidden space-y-1 md:block">
          {BUILT_STEPS.map((s, i) => (
            <li key={s} className={cn("flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm", s === named && "bg-accent font-medium text-accent-foreground")}>
              <span>{i + 1}. {STEP_LABELS[s]}</span>
              <Bar className="h-2.5 w-8" />
            </li>
          ))}
        </ol>
        <Control className="justify-start md:hidden" w="w-36" />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        {named ? <p className="text-lg font-semibold">{STEP_LABELS[named]}</p> : <Line w="w-28" h="h-7" />}
        <div className="flex flex-col gap-5">
          <Bar className="h-10 w-3/5 self-end rounded-2xl" />
          <Bar className="h-14 w-4/5 rounded-2xl" />
          <div className="flex flex-col gap-3 rounded-card border border-card-line bg-card px-5 py-4">
            <div>
              <Line w="w-48" />
              <Line w="w-28" />
            </div>
            <Line w="w-full" />
            <Line w="w-2/3" />
          </div>
        </div>
      </div>
      <div className={PREVIEW_PLACE}>
        <PreviewFrame alt=""><Bar className="size-full rounded-none" /></PreviewFrame>
        <div className="mt-3 flex items-center justify-center gap-3">
          <Control className="w-9 px-2" />
          <Line w="w-10" />
          <Control className="w-9 px-2" />
        </div>
      </div>
    </LoadingArea>
  );
}

/** The routes': the home, or one reel. */
export function ReelsLoading({ one }: { one: boolean }) {
  const step = useSearchParams().get("step");
  if (!one) return <HomeLoading />;
  return (
    <div className="flex flex-col gap-5">
      <BackLink />
      <PageHeader title="Reel" />
      <ReelSkeleton step={step} />
    </div>
  );
}
