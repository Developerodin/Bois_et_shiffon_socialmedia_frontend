"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { guardedNavigate } from "@/components/context/unsaved";
import { agentHref, navigate } from "@/lib/workspace-view";

/** Opens an agent's panel from wherever the person is: in this page's own peek when it has one, else on the Overview. */
export function useOpenAgent(): (key: string) => void {
  const router = useRouter();
  return useCallback((key) => {
    const { pathname, search } = window.location;
    guardedNavigate(() => navigate(router, agentHref(pathname, search, key), pathname));
  }, [router]);
}
