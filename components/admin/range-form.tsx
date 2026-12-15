import { RANGE_PRESETS, type readRange } from "@/components/admin/overview-range";
import { RangeProblem } from "@/components/admin/range-problem";
import { Segmented, withQuery } from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OVERVIEW_DEFAULT_DAYS } from "@/shared";

/**
 * A page's dates: links for the presets and a plain GET form for any others, so both work without JavaScript. `keep`:
 * the page's other choices, which new dates don't change. `allTime`: the page offers All time too.
 */
export function RangeForm({ path, view, problem, keep = {}, allTime }: { path: string; view: ReturnType<typeof readRange>; problem?: string; keep?: Record<string, string | undefined>; allTime?: boolean }) {
  const { preset, all, range, today } = view;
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
          options={[...RANGE_PRESETS.map((d) => ({ value: String(d), label: `${d} days` })), ...(allTime ? [{ value: "all", label: "All time" }] : [])]}
          value={all ? "all" : preset ? String(preset) : "custom"}
          href={(v) => withQuery(path, keep, { days: v === String(OVERVIEW_DEFAULT_DAYS) ? undefined : v })}
        />
        <form action={path} aria-label="Custom dates" className="flex flex-wrap items-end gap-3">
          {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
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
