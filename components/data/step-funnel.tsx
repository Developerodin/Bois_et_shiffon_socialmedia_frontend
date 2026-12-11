import { RollingNumber } from "@/components/data/rolling-number";
import { sliceColour } from "@/components/data/share-donut";

export type FunnelStep = { key: string; name: string; count: number };

const pct = (n: number, of: number) => (of ? `${((n / of) * 100).toFixed(1)}%` : "—");

/**
 * The steps to a purchase as centred bars on one scale (the largest step fills the width), each with its name, count,
 * share of the first step and share of the step before. A step can be larger than the one before (people skip steps): it
 * is drawn and written as it is, over 100%. Every number is text, so the bars are decoration.
 */
export function StepFunnel({ title, steps, unit, first, empty }: { title: string; steps: FunnelStep[]; /** What is counted: "people", "times". */ unit: string; /** The first step in words: "of those who looked". */ first: string; /** Said when no step was counted. */ empty: string }) {
  const top = Math.max(...steps.map((s) => s.count), 0);
  if (!top) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="@container">
      <ol data-draw aria-label={title} className="flex flex-col gap-4 @min-[40rem]:gap-2">
        {steps.map((s, i) => (
          <li key={s.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 @min-[40rem]:grid-cols-[11rem_minmax(0,1fr)_13rem]">
            <span className="text-sm">{s.name}</span>
            <span aria-hidden="true" className="col-span-2 row-start-2 flex h-6 justify-center @min-[40rem]:col-span-1 @min-[40rem]:col-start-2 @min-[40rem]:row-start-1 @min-[40rem]:h-11">
              {s.count > 0 ? <span data-mark="middle" className="h-full min-w-0.5 rounded-[4px]" style={{ width: `${(s.count / top) * 100}%`, background: sliceColour(i) }} /> : null}
            </span>
            <span className="contents @min-[40rem]:flex @min-[40rem]:flex-col @min-[40rem]:items-end">
              <span className="text-right text-sm font-semibold tabular-nums">
                <RollingNumber text={s.count.toLocaleString()} /> <span className="font-normal text-muted-foreground">{unit}</span>
              </span>
              <span className="col-span-2 text-xs tabular-nums text-muted-foreground @min-[40rem]:text-right">
                {i === 0 ? "First step" : (
                  <>
                    {pct(s.count, steps[0].count)} {first}
                    {i > 1 ? <><span className="@min-[40rem]:hidden"> · </span><span className="@min-[40rem]:block">{pct(s.count, steps[i - 1].count)} of the step before</span></> : null}
                  </>
                )}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
