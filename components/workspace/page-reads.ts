import { preloadCurrentWorkflow } from "@/components/workflow/api";
import { zoneUrl } from "@/components/shell/brand-zone";
import { fetchAhead } from "@/components/workspace/use-job";
import { ideasFacetsUrl, PLAN_IDEAS_PATHS } from "@/lib/ideas-filter";

/** The Social page's figures per channel. */
export const summaryUrl = (base: string) => `${base}/content/summary`;
/** The Overview's task groups. */
export const todayTasksUrl = (base: string) => `${base}/tasks?view=today`;

// Silent: a read that fails here is asked again by the page.
const read = (url: string) => void fetchAhead(url).catch(() => undefined);
/** What the workflow card on the calendar and the Social page reads. */
const workflowCard = (base: string) => {
  read(ideasFacetsUrl(base, "review"));
  void preloadCurrentWorkflow(base, fetchAhead);
};

/**
 * The first reads of a page, by its path, for a link to it that is about to be pressed (use-read-ahead.ts): the few its
 * first view waits for longest. Only reads the page makes through the shared cache, at the same addresses, so it uses
 * the answer; never one that costs credits or that our server passes on to Meta. `base`: the brand's API path;
 * `holds`: the role's permissions on the brand, the same the page and the API check.
 */
export const PAGE_READS: Record<string, (base: string, holds: (perm: string) => boolean, features: readonly string[]) => void> = {
  "/": (base, holds, features) => {
    if (!holds("brand.read")) return;
    read(`${base}/content`);
    read(`${base}/opportunities`);
    read(`${base}/${PLAN_IDEAS_PATHS.shortlisted}`);
    if (features.includes("tasks") && holds("tasks.read")) read(todayTasksUrl(base));
  },
  "/calendar": (base, holds) => {
    if (!holds("brand.read")) return;
    read(`${base}/content`);
    read(zoneUrl(base));
    if (holds("agents.read")) workflowCard(base);
  },
  "/social": (base, holds) => {
    if (!holds("brand.read")) return;
    read(summaryUrl(base));
    read(`${base}/content`);
    if (holds("agents.read")) workflowCard(base);
  },
};
