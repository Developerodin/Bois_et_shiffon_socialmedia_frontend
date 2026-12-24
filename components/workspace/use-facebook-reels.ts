import { READ_ONCE, STOP_GONE } from "@/components/shell/brand-zone";
import { JOB_INTERVALS, useJob } from "@/components/workspace/use-job";

const pickOn = (d: { facebookReels?: boolean }): boolean => d.facebookReels === true;

/**
 * Whether the server makes Facebook Reels here, as its content list says; a server that doesn't say so has them off.
 * Pages that poll the list get it from there. `ask`: read once, by itself, when it is needed (a page without the list).
 */
export const useFacebookReels = (base: string, ask?: boolean): boolean =>
  useJob(`${base}/content${ask === undefined ? "" : "?only=features"}`, { pick: pickOn as (d: never) => boolean, intervals: JOB_INTERVALS.always, done: READ_ONCE, stopOn: STOP_GONE, off: !ask }).data === true;
