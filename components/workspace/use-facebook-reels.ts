import { READ_ONCE, STOP_GONE } from "@/components/shell/brand-zone";
import { JOB_INTERVALS, useJob } from "@/components/workspace/use-job";

const pickOn = (d: { facebookReels?: boolean }): boolean => d.facebookReels === true;

/**
 * Whether the server makes Facebook Reels here, as its content list says; a server that doesn't say so has them off.
 * `ask`: read the list when nothing on the page has yet. Pages that poll it leave that out and get its answers.
 */
export const useFacebookReels = (base: string, ask = false): boolean =>
  useJob(`${base}/content`, { pick: pickOn as (d: never) => boolean, intervals: JOB_INTERVALS.always, done: READ_ONCE, stopOn: STOP_GONE, off: !ask }).data === true;
