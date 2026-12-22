import "server-only";
import { notFound } from "next/navigation";

// ponytail: delete with the flag: "scout-ideas" (the Scout idea list's switch), once it is on everywhere; and "multi-account" (several accounts of one network in Create
// with agents, on by default since 2026-12-22), with its WEB_FEATURES_OFF path, once the default has held on EC2.
export const WEB_FEATURE_LIST = ["library", "photoshoot", "reels", "stories", "inbox", "automations", "onboarding", "plans", "tasks", "data", "sales", "ads", "crm", "blog", "digest", "posteditor", "scout-ideas", "multi-account", "reviews"] as const;
export type WebFeature = (typeof WEB_FEATURE_LIST)[number];

const list = (name: string) =>
  (process.env[name] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

// Read on every call so flags follow the run-time environment, not the build.
/** On unless WEB_FEATURES_OFF names it (owner, 2026-12-22). */
const DEFAULT_ON: readonly WebFeature[] = ["multi-account"];

export function featureOn(feature: WebFeature, workspaceId: string | null): boolean {
  if (DEFAULT_ON.includes(feature)) return !list("WEB_FEATURES_OFF").includes(feature);
  if (list("WEB_FEATURES").includes(feature)) return true;
  return workspaceId !== null && list("WEB_FEATURE_WORKSPACES").includes(`${feature}:${workspaceId}`);
}

/** Every feature that is on for this workspace; the shell passes it to client components as data. */
export function featuresOn(workspaceId: string | null): WebFeature[] {
  return WEB_FEATURE_LIST.filter((f) => featureOn(f, workspaceId));
}

// Feature pages call this first; an unflagged route is a 404.
export function requireFeature(feature: WebFeature, workspaceId: string | null): void {
  if (!featureOn(feature, workspaceId)) notFound();
}
