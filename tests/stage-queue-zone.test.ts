import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The brand's posts are read; the brand's zone (an effect) is not yet.
vi.mock("@/components/workspace/use-job", () => ({
  JOB_INTERVALS: { always: [[Infinity, 6000]], publishing: [[Infinity, 5000]], preview: [[Infinity, 10000]] },
  useBrandData: () => ({ data: [{ id: "p1", title: "Near midnight", channel: "INSTAGRAM_POST", status: "AWAITING_APPROVAL", scheduledFor: "2026-12-02T18:45:00Z", studio: false, latest: null, workflowId: null }], failed: false, reload: async () => {} }),
  useJob: () => ({ data: null, failed: false, slow: false, status: null, reload: async () => {} }),
}));

import { StageQueue } from "@/components/workspace/content-panels";

describe("an agent's waiting list", () => {
  it("shows no post until the brand's zone is known, so no day is shown in the browser's zone first", () => {
    const html = renderToStaticMarkup(createElement(StageQueue, { base: "/api/v1/workspaces/w/brands/b", agentKey: "quality", exclude: [], onOpenPost: () => {} }));
    expect(html).toBe("");
  });
});
