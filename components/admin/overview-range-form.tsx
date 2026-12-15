import { OVERVIEW_PRESETS, type readOverview } from "@/components/admin/overview-range";
import { RangeProblem } from "@/components/admin/range-problem";
import { Segmented, withQuery } from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OVERVIEW_DEFAULT_DAYS } from "@/shared";

/** The Overview's dates: links for the presets and a plain GET form for any others, so both work without JavaScript. */
export function OverviewRangeForm({ view, problem }: { view: ReturnType<typeof readOverview>; problem?: string }) {
  const { preset, range, today, params } = view;
  const field = {
    type: "date",
    required: true,
    max: today,
    className: "w-auto pointer-coarse:min-h-11",
    "aria-invalid": problem ? true : undefined,
    "aria-describedby": problem ? "range-problem" : undefined,
  } as const;
  return (
    <div className="flex flex-col gap-3">
      {problem ? <RangeProblem id="range-problem">{problem}</RangeProblem> : null}
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <Segmented
          label="Period"
          options={OVERVIEW_PRESETS.map((d) => ({ value: String(d), label: `${d} days` }))}
          value={preset ? String(preset) : "custom"}
          href={(v) => withQuery("/admin", { metric: params.metric }, { days: v === String(OVERVIEW_DEFAULT_DAYS) ? undefined : v })}
        />
        <form action="/admin" aria-label="Custom dates" className="flex flex-wrap items-end gap-3">
          {params.metric ? <input type="hidden" name="metric" value={params.metric} /> : null}
          <label className="flex flex-col gap-1 text-meta text-muted-foreground">
            From
            <Input name="from" defaultValue={range.from} {...field} />
          </label>
          <label className="flex flex-col gap-1 text-meta text-muted-foreground">
            To
            <Input name="to" defaultValue={range.to} {...field} />
          </label>
          <Button type="submit" variant="outline" className="pointer-coarse:min-h-11">
            Apply
          </Button>
        </form>
      </div>
    </div>
  );
}
