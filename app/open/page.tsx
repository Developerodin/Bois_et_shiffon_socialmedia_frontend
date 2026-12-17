"use client";

import { useEffect } from "react";
import { setActiveContext } from "@/components/context/api";
import { linkedWorkflow, WORKFLOW_ID } from "@/lib/workflow-progress";

/**
 * Where a push notification's click lands (public/sw.js): makes the workflow's business the active one, then opens the
 * workflow on the calendar, which reads only the active business. A full load, so the app's frame reads the new cookies.
 * Access lost, or ids that don't look like ours: the calendar as it is.
 */
export default function OpenWorkflowPage() {
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const workspaceId = q.get("workspace") ?? "";
    const brandId = q.get("brand") ?? "";
    const workflow = linkedWorkflow(window.location.search);
    if (!workflow || !WORKFLOW_ID.test(workspaceId) || !WORKFLOW_ID.test(brandId)) return window.location.replace("/calendar");
    setActiveContext({ workspaceId, brandId }).then(
      () => window.location.replace(`/calendar?workflow=${workflow}`),
      // Signed out meanwhile: request() is already on its way to sign in, and back here after.
      (e: { status?: number }) => e?.status !== 401 && window.location.replace("/calendar"),
    );
  }, []);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-6 text-foreground">
      <p role="status" className="text-sm text-muted-foreground">Opening the workflow…</p>
    </main>
  );
}
