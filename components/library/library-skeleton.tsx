import { ImagePlus, RefreshCw } from "lucide-react";
import { Strip } from "@/components/data/report-bars";
import { Control, Line } from "@/components/settings/settings-skeletons";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { PageSection } from "@/components/ui/page-section";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { ToggleChip } from "@/components/ui/toggle-chip";
import { navFor } from "@/lib/nav";
import { TONE_GROUPS, type Tone } from "@/shared";

/** What the library shows while it loads, for the route and the page alike: its real frame, grey where its data goes. */

export const PHOTO_GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4";
export const LIBRARY_COLUMNS = "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]";
export const SWATCH = "flex min-w-20 flex-col items-center gap-2 rounded-inset border border-border px-3 py-3";
const GROUP_LABEL = { feel: "Feel", style: "Style", positioning: "Positioning" } as const;

/** The creative tones as chips, the chosen ones ticked. */
export function ToneChips({ tones, disabled, onToggle }: { tones: readonly Tone[]; disabled: boolean; onToggle: (tone: Tone) => void }) {
  return TONE_GROUPS.map((group) => (
    <fieldset key={group.key} disabled={disabled} className="flex flex-col gap-2">
      <legend className="mb-2 text-xs text-muted-foreground">{GROUP_LABEL[group.key]}</legend>
      <div className="flex flex-wrap gap-2">
        {group.tones.map((tone) => (
          <ToggleChip key={tone} checked={tones.includes(tone)} onChange={() => onToggle(tone)}>
            {tone}
          </ToggleChip>
        ))}
      </div>
    </fieldset>
  ));
}

const PhotoTiles = () => (
  <div className={PHOTO_GRID}>
    {Array.from({ length: 8 }, (_, i) => (
      <div key={i}>
        <Bar className="aspect-[4/5] h-auto w-full rounded-xl" />
        <div className="flex justify-center pt-2"><Line w="w-20" h="h-4" /></div>
      </div>
    ))}
  </div>
);

/** The photo picker's, under its title. */
export const PickerLoading = () => (
  <LoadingArea label="Loading photos" className="flex flex-col gap-4">
    <Strip words={["Website", "Uploads"]} />
    <div className="max-h-[60vh] overflow-hidden p-2"><PhotoTiles /></div>
  </LoadingArea>
);

/** `canEdit`, `canUpload`: the route doesn't know them yet and takes them as yes. */
export function LibraryLoading({ canEdit = true, canUpload = true }: { canEdit?: boolean; canUpload?: boolean }) {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={navFor("/library").title}
        actions={
          <Button variant="outline" disabled>
            <RefreshCw aria-hidden="true" />
            Refresh
          </Button>
        }
      />
      <div className={LIBRARY_COLUMNS}>
        <PageSection
          id="photos"
          title="Photos"
          description={<Line w="w-48" />}
          actions={
            canUpload ? (
              <Button disabled>
                <ImagePlus aria-hidden="true" />
                Add photos
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">Your role can&apos;t add photos.</p>
            )
          }
        >
          <LoadingArea label="Loading your brand and photos" className="flex flex-col gap-4">
            <Strip words={["Website", "Uploads"]} />
            {/* The status lines: no height of their own, but a gap on each side. */}
            <div />
            <PhotoTiles />
          </LoadingArea>
        </PageSection>
        <div className="flex flex-col gap-6">
          <PageSection id="palette" title="Brand colour palette" actions={canEdit ? <Control className="w-32" w="w-20" /> : null}>
            <div aria-hidden="true" className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-3">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className={SWATCH}>
                    <Bar className="size-8 rounded-full" />
                    <Line w="w-12" h="h-4" />
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-3">
                <Bar className="size-10 rounded-lg" />
                <div>
                  <Line w="w-36" />
                  <Line w="w-52" />
                </div>
              </div>
            </div>
          </PageSection>
          <PageSection id="tone" title="Creative tone">
            {/* Hidden from screen readers: none is ticked yet, which would be read as the brand's choice. */}
            <div aria-hidden="true" className="flex flex-col gap-4">
              <ToneChips tones={[]} disabled onToggle={() => {}} />
              <div />
              {canEdit ? null : <p className="text-sm text-muted-foreground">Your role can&apos;t change the brand look.</p>}
              <div><Button disabled>Save changes</Button></div>
            </div>
          </PageSection>
        </div>
      </div>
    </div>
  );
}
