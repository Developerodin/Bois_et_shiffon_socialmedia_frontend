import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import { CLIENT_TAG } from "@/lib/net";
import type { ShellResponse } from "@/shared";

/** Build an API path: every interpolated value is URL-encoded, so an id can never add a path segment or a query. */
export function api(strings: TemplateStringsArray, ...values: (string | number)[]) {
  return strings.reduce((path, part, i) => path + encodeURIComponent(String(values[i - 1])) + part);
}

/**
 * The request both calls below make, as the signed-in person (their cookie is forwarded). 401 sends them to sign in
 * again, carrying the page being viewed (x-pathname, set in middleware) so sign-in returns there.
 */
async function request(path: string, init?: RequestInit): Promise<Response> {
  const base = process.env.SERVER_URL ?? "http://localhost:3101";
  const cookie = (await cookies()).toString();
  // A write with the person's cookie must say it comes from the website, or the server's cross-origin check refuses it.
  const write = !!init?.method && !/^(GET|HEAD)$/i.test(init.method);
  const origin: Record<string, string> = write ? { origin: new URL(process.env.WEB_ORIGIN ?? "http://localhost:3100").origin } : {};
  const res = await fetch(base + path, {
    ...init,
    cache: "no-store",
    headers: { ...(cookie ? { cookie } : {}), ...origin, "x-client": CLIENT_TAG, ...init?.headers },
  });
  if (res.status === 401) {
    const here = (await headers()).get("x-pathname");
    // Same-site paths only ("//host" would be an open redirect).
    const next = here && here.startsWith("/") && !here.startsWith("//") ? `&next=${encodeURIComponent(here)}` : "";
    redirect(`/login?expired=1${next}`);
  }
  return res;
}

/**
 * Call the Server API from a server component. 401 goes to sign-in; 403/404 show the not-found page; anything else
 * non-2xx reaches the error page.
 */
export async function serverFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await request(path, init);
  if (res.status === 403 || res.status === 404) notFound();
  if (!res.ok) throw new Error(`server ${res.status}`);
  return (await res.json()) as T;
}

/**
 * GET one part of a page that still shows when this part fails: the caller gets the status (0: no usable answer)
 * instead of the not-found or error page. 401 still goes to sign-in. Failures on the server's side are logged here, as
 * nothing is thrown for Next to log: the path without its query, and the status.
 */
export async function serverRead<T>(path: string): Promise<{ ok: true; data: T } | { ok: false; status: number }> {
  let res: Response;
  try {
    res = await request(path);
  } catch (e) {
    unstable_rethrow(e); // the sign-in redirect
    console.error(e);
    return { ok: false, status: 0 };
  }
  const body = await res.json().catch(() => null);
  if (res.ok && body) return { ok: true, data: body as T };
  if (res.ok || res.status >= 500) console.error(`server ${res.status}${res.ok ? " (unreadable answer)" : ""} ${path.split("?")[0]}`);
  return { ok: false, status: res.ok ? 0 : res.status };
}

/** The shell data, fetched once per request however many layouts and pages ask. */
export const getShell = cache(() => serverFetch<ShellResponse>(api`/api/v1/me/shell`));
