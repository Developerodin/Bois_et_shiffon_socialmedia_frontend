import type { InvitationStatus } from "@/components/settings/api";
import { timeAgo } from "@/lib/time";
import { cantGiveReason } from "@/components/settings/permission-groups";
import { CLIENT_KEY } from "@/shared";

/**
 * Members' Last active. No record: "Not recorded yet" for people who joined before recording started (`since`),
 * "Never" for people who joined after (owner's answer, Q5). Unknown `since`: "Not recorded yet".
 */
export function lastActiveLabel(m: { lastActiveAt: string | null; joinedAt: string }, since: string | null, now = Date.now()) {
  if (m.lastActiveAt) {
    const ago = timeAgo(m.lastActiveAt, now);
    return ago === "just now" ? "Active just now" : `Active ${ago}`;
  }
  return since && Date.parse(m.joinedAt) >= Date.parse(since) ? "Never" : "Not recorded yet";
}

/** The Ends column: what happened to the link, and when. Replaced takes its date from revokedAt (set with it). */
export function invitationEnds(
  inv: { status: InvitationStatus; expiresAt: string; acceptedAt: string | null; revokedAt: string | null },
  date: (iso: string) => string,
) {
  switch (inv.status) {
    case "PENDING":
      return `Expires ${date(inv.expiresAt)}`;
    case "EXPIRED":
      return `Expired ${date(inv.expiresAt)}`;
    case "ACCEPTED":
      return inv.acceptedAt ? `Accepted ${date(inv.acceptedAt)}` : "Accepted";
    case "REVOKED":
      return inv.revokedAt ? `Revoked ${date(inv.revokedAt)}` : "Revoked";
    case "REPLACED":
      return inv.revokedAt ? `Replaced ${date(inv.revokedAt)}` : "Replaced";
  }
}

/**
 * The server's own-role rule (workspace-admin.ts changeMemberRole): the one change you may make to your own workspace
 * role is an Owner stepping down to a lower role. The last-owner guard is the server's to enforce.
 */
export function ownRoleChange(currentSlug: string | null | undefined, targetSlug: string | null | undefined): "stepDown" | "refused" {
  return currentSlug === "owner" && targetSlug !== "owner" ? "stepDown" : "refused";
}

/**
 * The workspace roles someone may give (the server's assertCanGive): every key of the role is one they can give. `can`
 * may hold an open project's keys too, so a role can be offered that the server then refuses, with its reason.
 */
export const givableRoles = <R extends { permissions: readonly string[] }>(roles: readonly R[], can: ReadonlySet<string>) =>
  roles.filter((r) => r.permissions.every((k) => cantGiveReason(k, can) === null));

export const SELF_PROJECT_ROLE = "You can't change your own project role.";
export const PEER_PROJECT_ROLE = "Their project role is equal to or stronger than yours.";

/**
 * The server's project rule (project-members.ts assertOutranks), so a row the actor can't act on shows why before a
 * click. `wsPerms`: the actor's workspace permissions; `projectPerms`: theirs on this project (workspace ∪ grant);
 * `projectKeys`: the catalogue's project-scope keys. Null: allowed. The server decides; this only explains.
 */
export function projectRoleRefusal(a: {
  self: boolean;
  wsPerms: ReadonlySet<string>;
  projectPerms: ReadonlySet<string>;
  projectKeys: ReadonlySet<string>;
  target: readonly string[];
}): string | null {
  if (a.self) return SELF_PROJECT_ROLE;
  // Owners (workspace.manage) and workspace roles holding project.members.manage manage every project.
  if (a.wsPerms.has("workspace.manage") || a.wsPerms.has("project.members.manage")) return null;
  // The client key restricts and gives nothing: it counts on neither side.
  const held = [...a.projectPerms].filter((k) => a.projectKeys.has(k) && k !== CLIENT_KEY);
  const target = new Set(a.target.filter((k) => k !== CLIENT_KEY));
  return [...target].every((k) => held.includes(k)) && held.some((k) => !target.has(k)) ? null : PEER_PROJECT_ROLE;
}
