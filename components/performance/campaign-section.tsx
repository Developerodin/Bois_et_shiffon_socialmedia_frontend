"use client";

import { useCallback, type ReactNode } from "react";
import { ApiError, request } from "@/components/settings/api";
import { LoadError, useLoad, type LiveFix } from "@/components/settings/shared";

/**
 * One section of the campaign panel, read when the panel opens (targeting, products): one read per URL, so a range
 * change or a re-render asks nothing; no reload on focus. A 404 (a campaign the server hasn't read yet) reads as
 * `notFound`; a 403 hides the section; an error shows the server's words with a retry. `reason` gives the paragraph
 * shown instead of `children` (null: show them). `fix`: for a section read live from the platform, how to fix it. `notFound` must be stable (a module constant).
 */
export function CampaignSection<T>({ id, title, url, notFound, skeleton, reason, fix, children }: {
  id: string;
  title: string;
  url: string;
  notFound: T;
  skeleton: ReactNode;
  reason: (data: T) => string | null;
  fix?: LiveFix;
  children: (data: T) => ReactNode;
}) {
  const fetcher = useCallback(async (): Promise<T> => {
    try {
      return await request<T>(url);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return notFound;
      throw e;
    }
  }, [url, notFound]);
  const { state, reload } = useLoad(fetcher);
  if (state.kind === "forbidden") return null;
  let body: ReactNode;
  if (state.kind === "loading") body = skeleton;
  else if (state.kind === "error") body = <LoadError message={state.message} onRetry={reload} problem={fix && { ...fix, cause: state.cause }} />;
  else {
    const why = reason(state.data);
    body = why === null ? children(state.data) : <p className="text-sm text-muted-foreground">{why}</p>;
  }
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-sm font-semibold text-foreground">{title}</h3>
      {body}
    </section>
  );
}
