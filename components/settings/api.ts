// Client-side contract for the RBAC API
// (docs/superpowers/specs/2026-10-21-rbac-api-contract.md). Keep in sync with the route handlers.
import { NetworkError, send, SLOW_MS, type SendInit } from "@/lib/net";
import { openPaywall, refusalOf } from "@/lib/paywall";
import { clearAllRecent } from "@/lib/recent";
import { sendUpload } from "@/lib/upload";
import type { AdminCurrencyRates, AdminPersonAction, AdminPersonActionResult, AdminPlanRequest, AdminPlanResult, AdminXRequest, AdminXResult, ConnectionProblem, SetCurrencyRateBody, SupportRequestBody } from "@/shared";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** The problem JSON's stable `code` (e.g. "story.expiredConfirm"), when it has one. */
    public code?: string,
    /** The parsed error body (or the streamed error line), for fields beyond message and code. */
    public data?: unknown,
  ) {
    super(message);
  }
}

export type Permission = {
  key: string;
  category: string;
  description: string;
  scope: RoleScope;
};

export type Role = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  scope: RoleScope;
  permissions: string[];
  memberCount: number;
  /** Sent by servers from Phase 3 on: the stale-edit check is offered only when present. */
  updatedAt?: string;
  /** Distinct people holding it: workspace members for a workspace role, project grants for a project role. */
  peopleCount?: number;
  /** The viewer holds it (their workspace role or a project grant), so they can't edit it. */
  heldByMe?: boolean;
  /** Keys the server keeps on this role whatever a save sends: the editor shows no checkbox for them. */
  fixedPermissions?: string[];
};

type HolderPerson = { name: string | null; email: string };
/** Who holds a role: `people` only for callers with members.read; counts only for roles.manage alone. */
export type RoleHolders = {
  total: number;
  people?: (HolderPerson & { memberId: string })[];
  projects?: { brandId: string; brandName: string; count: number; people?: (HolderPerson & { grantId: string })[] }[];
  /** People holding it only on projects the viewer can't open: never named. */
  otherPeople?: number;
};

/** WORKSPACE roles go on workspace members; PROJECT roles on one project (brand). */
export type RoleScope = "WORKSPACE" | "PROJECT";

export type MemberStatus = "ACTIVE" | "INVITED" | "DISABLED";

export type Member = {
  id: string;
  userId: string;
  name: string | null;
  email: string;
  status: MemberStatus;
  role: { id: string; name: string; slug: string };
  /** The workspace's creator (or whoever it was handed to): can't be changed or removed. */
  isPrimaryOwner: boolean;
  joinedAt: string;
  /** Their last request in this workspace (recorded at most hourly); null: none recorded. */
  lastActiveAt: string | null;
};

export const INVITATION_STATUSES = ["PENDING", "ACCEPTED", "EXPIRED", "REVOKED", "REPLACED"] as const;
/** REPLACED: a resend (or a new invitation to the same person) took its place. */
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export type Invitation = {
  id: string;
  email: string;
  role: { id: string; name: string };
  project: string | null;
  status: InvitationStatus;
  expiresAt: string;
  createdAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  invitedBy: string | null;
  /** The invite email's delivery, for Pending rows. */
  emailStatus: string | null;
};

export type InvitationPage = {
  invitations: Invitation[];
  page: number;
  pageSize: number;
  total: number;
  counts: Record<"ALL" | InvitationStatus, number>;
};
export type InvitationSent = { invitation: Invitation; inviteUrl: string; emailDelivery: EmailDelivery };

export type EmailDelivery = "sent" | "queued" | "not_configured";

export type PublicInvitation = {
  email: string;
  workspaceName: string;
  projectName: string | null;
  roleName: string;
  expiresAt: string;
  existingAccount: boolean;
  /** Whose session this is: the invited account's, another account's (never named), or none. */
  signedIn?: "invitee" | "other" | null;
};

export type RequestOptions = SendInit & {
  /**
   * Streamed (JSON-lines) answer: each progress line arrives here. send()'s AbortSignal.timeout keeps running while
   * the body is read, so a streamed call must pass a long `timeoutMs`; the 30 s default cuts a long answer off
   * as "The answer stopped partway".
   */
  onLine?: (line: unknown) => void;
  /** An upload's whole percent of bytes sent (lib/upload.ts): 100 while the server still has to answer. */
  onUpload?: (percent: number) => void;
};

/** A 402 carrying a paywall refusal opens the paywall; the caller still gets its error. */
function refuse(body: unknown) {
  const refusal = refusalOf(body);
  if (refusal) openPaywall(refusal);
}

/** Reads a JSON-lines answer: progress lines go to onLine, the closing line resolves or rejects the call. */
async function readLines<T>(body: ReadableStream<Uint8Array>, onLine?: (line: unknown) => void): Promise<T> {
  const lost = () => new ApiError(0, "The answer stopped partway. Try again.");
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (value) buffer += decoder.decode(value, { stream: !done });
      for (let end = buffer.indexOf("\n"); end >= 0; end = buffer.indexOf("\n")) {
        const text = buffer.slice(0, end).trim();
        buffer = buffer.slice(end + 1);
        if (!text) continue; // keep-alive
        const line = JSON.parse(text) as { type?: string; result?: T; status?: number; detail?: string; code?: string };
        if (line.type === "done") return line.result as T;
        // The line is the error's data, so a streamed 402 still carries planRequired and the code.
        if (line.type === "error") {
          if (line.status === 402) refuse(line);
          throw new ApiError(line.status ?? 500, line.detail ?? "Request failed", line.code, line);
        }
        onLine?.(line);
      }
      if (done) throw lost(); // ended before its last line
    }
  } catch (error) {
    // A dropped connection, a send() timeout during the read, or a garbled line: all a lost answer.
    throw error instanceof ApiError ? error : lost();
  }
}

// Errors are problem+json {type,title,status,detail?}; surface detail/title when present.
export async function request<T>(url: string, init: RequestOptions = {}): Promise<T> {
  const { onLine, onUpload, headers: callerHeaders, ...rest } = init;
  const headers = new Headers();
  // Only a string body is JSON; FormData needs the browser to set its own multipart boundary.
  if (typeof rest.body === "string") headers.set("Content-Type", "application/json");
  if (onLine) headers.set("Accept", "application/x-ndjson");
  new Headers(callerHeaders).forEach((v, k) => headers.set(k, v));
  let res: Response;
  try {
    res = await (onUpload ? sendUpload(url, { ...rest, headers }, onUpload) : send(url, { cache: "no-store", ...rest, headers }));
  } catch (error) {
    // Offline, timed out, server unreachable: status 0, with a message that says which (lib/net.ts).
    if (error instanceof NetworkError) throw new ApiError(0, error.message);
    throw error;
  }
  if (res.status === 401 && url.startsWith("/api/")) redirectToLogin();
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code: string | undefined;
    let data: unknown;
    try {
      const body = (await res.json()) as { detail?: string; title?: string; code?: string };
      message = body.detail || body.title || message;
      code = body.code;
      data = body;
    } catch {
      // Non-JSON error body; keep the generic message.
    }
    if (res.status === 402) refuse(data);
    throw new ApiError(res.status, message, code, data);
  }
  if (res.status === 204) return undefined as T;
  if (res.body && res.headers.get("content-type")?.includes("application/x-ndjson")) return readLines<T>(res.body, onLine);
  // An empty or cut-off body (e.g. the server restarting mid-reply) is an ApiError the caller already handles, status 0
  // like no answer: the outcome is unknown (a paid press keeps its request id; see lib/presser.ts). Not a res.status error,
  // not an uncaught SyntaxError ("Unexpected end of input").
  try {
    return (await res.json()) as T;
  } catch (error) {
    if (error instanceof SyntaxError) throw new ApiError(0, "The server's reply was cut off. Try again.");
    throw error;
  }
}

const PUBLIC_PAGES = ["/login", "/invite/", "/forgot-password", "/reset-password"];
let redirecting = false;
let held = 0;

/**
 * While a report is being written: the bell and the agents poll all the time, and a 401 to any of them would take the
 * page, and the text, away. Returns the release; the next 401 after it goes to sign-in as usual.
 */
export function holdPage() {
  held++;
  return () => void held--;
}

/** Session expired: go sign in, then come back here. Once per page; never from the public account pages. */
export function redirectToLogin() {
  if (typeof window === "undefined" || redirecting || held) return;
  const { pathname, search } = window.location;
  if (PUBLIC_PAGES.some((p) => pathname.startsWith(p))) return;
  redirecting = true;
  clearAllRecent(); // the next person on this browser must not see what this one opened
  window.location.assign(`/login?expired=1&next=${encodeURIComponent(pathname + search)}`);
}

export function errorMessage(err: unknown, fallback = "Something went wrong. Try again.") {
  return err instanceof ApiError ? err.message : fallback;
}

const ws = (workspaceId: string) => `/api/v1/workspaces/${encodeURIComponent(workspaceId)}`;
const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const settingsApi = {
  myPermissions: (w: string, b?: string | null) =>
    request<{ permissions: string[] }>(`${ws(w)}/my-permissions${b ? `?brandId=${encodeURIComponent(b)}` : ""}`),
  permissions: () => request<{ permissions: Permission[] }>("/api/v1/permissions"),

  roles: (w: string) => request<{ roles: Role[] }>(`${ws(w)}/roles`),
  createRole: (w: string, body: { name: string; description?: string; scope: RoleScope; permissions: string[] }) =>
    request<{ role: Role }>(`${ws(w)}/roles`, json("POST", body)),
  updateRole: (
    w: string,
    id: string,
    body: { name?: string; description?: string; permissions?: string[]; expectedUpdatedAt?: string },
  ) => request<{ role: Role }>(`${ws(w)}/roles/${encodeURIComponent(id)}`, json("PATCH", body)),
  deleteRole: (w: string, id: string) =>
    request<void>(`${ws(w)}/roles/${encodeURIComponent(id)}`, { method: "DELETE" }),
  roleHolders: (w: string, id: string) => request<RoleHolders>(`${ws(w)}/roles/${encodeURIComponent(id)}/holders`),

  /** `lastActiveSince`: when Last active started being recorded (older members without one: "Not recorded yet"). */
  members: (w: string) => request<{ members: Member[]; me: string; lastActiveSince?: string | null }>(`${ws(w)}/members`),
  transferPrimaryOwner: (w: string, id: string) =>
    request<{ ok: true }>(`${ws(w)}/members/${encodeURIComponent(id)}/primary-owner`, { method: "POST" }),
  updateMember: (w: string, id: string, roleId: string) =>
    request<{ member: Member }>(`${ws(w)}/members/${encodeURIComponent(id)}`, json("PATCH", { roleId })),
  removeMember: (w: string, id: string) =>
    request<void>(`${ws(w)}/members/${encodeURIComponent(id)}`, { method: "DELETE" }),

  /** One page of 50, with every status's count for the same search. */
  invitations: (w: string, q: { page: number; status?: InvitationStatus; q?: string }) => {
    const params = new URLSearchParams({ page: String(q.page) });
    if (q.status) params.set("status", q.status);
    if (q.q) params.set("q", q.q);
    return request<InvitationPage>(`${ws(w)}/invitations?${params}`);
  },
  invite: (w: string, body: { email: string; roleId: string }) => request<InvitationSent>(`${ws(w)}/invitations`, json("POST", body)),
  /** A new link to the same person; the old one stops working and shows Replaced. */
  resendInvitation: (w: string, id: string) =>
    request<InvitationSent>(`${ws(w)}/invitations/${encodeURIComponent(id)}/resend`, { method: "POST" }),
  revokeInvitation: (w: string, id: string) =>
    request<void>(`${ws(w)}/invitations/${encodeURIComponent(id)}`, { method: "DELETE" }),

  projectPeople: (w: string, b: string) => request<ProjectPeople>(`${brand(w, b)}/members`),
  addToProject: (w: string, b: string, body: { email: string; roleId: string }) =>
    request<{ invited: boolean; inviteUrl?: string; emailDelivery?: EmailDelivery }>(`${brand(w, b)}/members`, json("POST", body)),
  changeProjectRole: (w: string, b: string, grantId: string, roleId: string) =>
    request<{ ok: true }>(`${brand(w, b)}/members/${encodeURIComponent(grantId)}`, json("PATCH", { roleId })),
  removeFromProject: (w: string, b: string, grantId: string) =>
    request<void>(`${brand(w, b)}/members/${encodeURIComponent(grantId)}`, { method: "DELETE" }),
  revokeProjectInvitation: (w: string, b: string, id: string) =>
    request<void>(`${brand(w, b)}/invitations/${encodeURIComponent(id)}`, { method: "DELETE" }),
  resendProjectInvitation: (w: string, b: string, id: string) =>
    request<InvitationSent>(`${brand(w, b)}/invitations/${encodeURIComponent(id)}/resend`, { method: "POST" }),

  connections: (w: string, b: string) =>
    request<{ providers: ProviderInfo[]; connections: Connection[]; /** The X account of a workspace X was stopped for: only to see and disconnect. */ stopped?: Connection[] }>(connectionsUrl(w, b)),
  startConnect: (w: string, b: string, provider: Provider) =>
    request<{ url: string }>(`${brand(w, b)}/connections/start`, json("POST", { provider })),
  disconnect: (w: string, b: string, id: string) =>
    request<{ cancelled: number }>(`${brand(w, b)}/connections/${encodeURIComponent(id)}`, { method: "DELETE" }),
  connectShopify: (w: string, b: string, body: { shop: string; accessToken: string }) =>
    request<{ connection: Connection }>(`${brand(w, b)}/integrations/shopify`, json("POST", body)),
  /** Per-brand: `{ shop }` → AskCart's connect page to go to. Single-store (interim): no shop → the connection. */
  connectAskCart: (w: string, b: string, shop?: string) =>
    request<{ connection?: Connection; url?: string }>(`${brand(w, b)}/integrations/shopify/askcart`, json("POST", shop ? { shop } : {})),
  /**
   * Shopify MCP: the store's address → the connection, once the store answered a catalogue search. Products only.
   * `warning` when the store's own domain isn't the brand's website.
   */
  /** Meta Ads on a System User token from Business Manager (never expires); replaces personal logins in place. */
  connectMetaSystemToken: (w: string, b: string, token: string) =>
    request<{ connections: Connection[] }>(`${brand(w, b)}/integrations/meta-ads/system-token`, json("POST", { token })),
  /** The accounts a login sees, to choose from after it (`login`: the callback's `connectLogin`). `others`: connected ones it can't see. `analytics` (Meta Ads): the account Analytics shows now, null for none; absent from an older server, which doesn't take one either. `keep`: that account, when this login can't see it and it is still connected. 410: expired or used. */
  login: (w: string, b: string, login: string) =>
    request<{ accounts: LoginAccount[]; max: number; others: string[]; analytics?: string | null; keep?: { id: string; name: string } | null }>(`${brand(w, b)}/connections/login?state=${encodeURIComponent(login)}`),
  /** Connects `accountIds` and disconnects `disconnect`, all or nothing; then Meta is asked about the account for Analytics, hence the longer wait. 409: those connections changed since the list was read. */
  saveLogin: (w: string, b: string, body: { state: string; accountIds: string[]; disconnect: { id: string; updatedAt: string }[]; analytics?: string }) =>
    request<LoginSaved>(`${brand(w, b)}/connections/login`, { ...json("POST", body), timeoutMs: SLOW_MS }),
  cancelLogin: (w: string, b: string, login: string) =>
    request<void>(`${brand(w, b)}/connections/login?state=${encodeURIComponent(login)}`, { method: "DELETE" }),
  connectShopifyMcp: (w: string, b: string, shop: string) =>
    request<{ connection: Connection; warning?: string }>(`${brand(w, b)}/integrations/shopify/mcp`, json("POST", { shop })),

  // Platform admins only (Platform admin → AI models); not per workspace.
  currencyRates: () => request<AdminCurrencyRates>("/api/v1/admin/rates"),
  setCurrencyRate: (body: SetCurrencyRateBody) => request<AdminCurrencyRates>("/api/v1/admin/rates", json("POST", body)),
  personAction: (userId: string, action: AdminPersonAction) => request<AdminPersonActionResult>(`/api/v1/admin/people/${encodeURIComponent(userId)}/${action}`, { method: "POST" }),
  reportProblem: (body: SupportRequestBody) => request<{ ok: true }>("/api/v1/support-requests", json("POST", body)),
  setWorkspaceX: (workspaceId: string, allowed: boolean) => request<AdminXResult>(`/api/v1/admin/workspaces/${encodeURIComponent(workspaceId)}/x`, json("PUT", { allowed } satisfies AdminXRequest)),
  resolveRequest: (id: string) => request<{ ok: true }>(`/api/v1/admin/requests/${encodeURIComponent(id)}/resolve`, { method: "POST" }),
  setWorkspacePlan: (workspaceId: string, planId: string | null) => request<AdminPlanResult>(`/api/v1/admin/workspaces/${encodeURIComponent(workspaceId)}/plan`, json("POST", { planId } satisfies AdminPlanRequest)),
  aiModels: () => request<AiModelSettings>("/api/v1/ai-models"),
  saveAiModel: (m: AiModel) => request<AiModelSettings>("/api/v1/ai-models", json("PUT", m)),
  deleteAiModel: (name: string) => request<AiModelSettings>(`/api/v1/ai-models/${encodeURIComponent(name)}`, { method: "DELETE" }),
  saveAiTier: (t: { tier: AiTierName; model: string; backup: string | null }) => request<AiModelSettings>("/api/v1/ai-tiers", json("PUT", t)),
};

export type AiTierName = "heavy" | "medium" | "light";
export type AiModel = {
  name: string;
  inputUsdPerM: number;
  cachedUsdPerM: number;
  outputUsdPerM: number;
  cacheBreakpoints: boolean;
  evalCandidate: boolean;
  judgeRank: 1 | 2 | null;
};
export type AiModelSettings = {
  models: (AiModel & { updatedAt: string; updatedBy: string | null })[];
  tiers: { tier: AiTierName; model: string | null; backup: string | null; updatedAt: string | null }[];
};

const brand = (w: string, b: string) => `${ws(w)}/brands/${encodeURIComponent(b)}`;
/** The brand's connected accounts: read by Settings and by the reel's Publish step. */
export const connectionsUrl = (w: string, b: string) => `${brand(w, b)}/connections`;

/** Emails (and invitations) come only to people who manage the project (project.members.manage). */
export type ProjectPeople = {
  viaWorkspace: { userId: string; name: string | null; email?: string; role: string }[];
  /** `role.permissions` and `grantedAt` only for managers. */
  people: { id: string; userId: string; name: string | null; email?: string; role: { id: string; name: string; permissions?: string[] }; grantedAt?: string }[];
  invitations: { id: string; email: string; role: { id: string; name: string }; expiresAt: string }[];
  roles: { id: string; name: string; description: string | null }[];
  /** The caller's user id: managers only. */
  me?: string;
};

export type Provider = "META" | "INSTAGRAM" | "THREADS" | "GOOGLE" | "GOOGLE_BUSINESS" | "REDDIT" | "PINTEREST" | "SHOPIFY" | "META_ADS" | "GOOGLE_ADS" | "YOUTUBE" | "LINKEDIN" | "X";
/**
 * `kind`: "oauth" signs in on the platform; "token" (Shopify) takes a pasted Admin API token in a dialog.
 * `askCart` (Shopify only): how this platform reads a store through AskCart, with no token: "per-brand" (each brand
 * connects its own store on AskCart's page), "single-store" (interim: one store, one press), or null (not set up).
 * `mcp` (Shopify only): whether a store can be connected through Shopify MCP (products only, no install).
 */
export type ProviderInfo = {
  provider: Provider; label: string; configured: boolean; kind: "oauth" | "token"; askCart?: "per-brand" | "single-store" | null; mcp?: boolean;
};
/**
 * `detail`: tells same-named ones apart (a currency, an address). `group`: the company that owns it. `note`: something
 * to know about it ("Payment due in Meta"). `selected`: ticked when the list opens. `connection`: set when this brand
 * has it connected already, with the posts scheduled to it.
 */
export type LoginAccount = {
  id: string;
  name: string;
  detail: string | null;
  group: string | null;
  note: string | null;
  selected: boolean;
  connection: { updatedAt: string; scheduled: number } | null;
};
/** Counts. `kept`: ticked ad accounts that stay on their working system user token. `analytics`: false when the account for Analytics couldn't be set (the connections were saved). */
export type LoginSaved = { connected: number; kept: number; disconnected: number; cancelledPosts: number; analytics?: boolean };
export type Connection = {
  id: string;
  provider: Provider;
  displayName: string;
  status: "ACTIVE" | "ERROR" | "REVOKED";
  lastError: string | null;
  /** Why it doesn't work, or that its access ends soon (then with status ACTIVE). Absent: only `lastError` is known. */
  problem?: ConnectionProblem;
  tokenExpiresAt: string | null;
  connectedAt: string;
  /** Moves on status changes and token refreshes too: the last time anything changed on this connection. */
  updatedAt?: string;
  /** The Meta ad account Analytics shows (one per brand). */
  inAnalytics?: true;
  /** A Shopify store read through Shopify MCP: products only, no orders. */
  via?: "mcp";
  /** Meta Ads only: the ad account's id ("act_123"), since several can share a name. */
  accountId?: string;
  /** X only: whether the account had X Premium when it was last connected (posts over 280 characters need it). */
  premium?: boolean;
  /**
   * Only on the Shopify store products are read from, when the brand's last product sync read it: when it ran and how
   * it went ("incomplete": only part was read, or the store listed nothing once).
   */
  lastSyncAt?: string;
  lastSyncState?: "ok" | "incomplete" | "failed";
  /** On that same store while a product sync is queued or running, also before a first sync is on record. */
  syncRunning?: true;
};

export const authApi = {
  invitation: (token: string) =>
    request<PublicInvitation>(`/api/v1/auth/invitations/${encodeURIComponent(token)}`),
  sendCode: (token: string) => request<{ ok: true }>("/api/v1/auth/invitations/code", json("POST", { token })),
  accept: (body: { token: string; name?: string; password?: string; code?: string }) =>
    request<{ ok: true }>("/api/v1/auth/invitations/accept", json("POST", body)),
  forgot: (email: string) => request<{ ok: true; emailConfigured?: false }>("/api/v1/auth/password/forgot", json("POST", { email })),
  reset: (token: string, password: string) =>
    request<{ ok: true }>("/api/v1/auth/password/reset", json("POST", { token, password })),
};
