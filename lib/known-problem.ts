import { ACCOUNT_PROBLEMS, type AccountProblemId, type ProblemButton } from "@/shared";

/** A stored cause's steps and buttons; undefined for none, or one this version doesn't know (a newer server's). */
export const knownProblem = (cause: AccountProblemId | undefined): { steps: readonly string[]; buttons: readonly ProblemButton[] } | undefined =>
  cause && Object.hasOwn(ACCOUNT_PROBLEMS, cause) ? ACCOUNT_PROBLEMS[cause] : undefined;

/**
 * The cause in a live read's error answer (ApiError.data, the server's ApiProblem), for FixProblem. Undefined: none, one
 * this version doesn't know, or one that only means waiting (busy, no answer), whose sentence speaks of the next sync:
 * the server's own words say when to try again. A fault of ours has no steps either, but says so.
 */
export function liveCause(data: unknown): AccountProblemId | undefined {
  const cause = (data as { cause?: unknown } | null | undefined)?.cause;
  if (typeof cause !== "string") return undefined;
  const id = cause as AccountProblemId;
  return id === "ours" || knownProblem(id)?.steps.length ? id : undefined;
}
