import { ACCOUNT_PROBLEMS, type AccountProblemId, type ProblemButton } from "@/shared";

/** A stored cause's steps and buttons; undefined for none, or one this version doesn't know (a newer server's). */
export const knownProblem = (cause: AccountProblemId | undefined): { steps: readonly string[]; buttons: readonly ProblemButton[] } | undefined =>
  cause && Object.hasOwn(ACCOUNT_PROBLEMS, cause) ? ACCOUNT_PROBLEMS[cause] : undefined;
