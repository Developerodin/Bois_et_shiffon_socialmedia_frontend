// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/workspace/use-job", async (original) => ({ ...(await original<object>()), useJob: () => ({ data: null, failed: false, slow: false, status: null, reload: async () => {} }), useBrandData: () => ({ data: null, failed: false, reload: async () => {} }) }));

import { NextStep, type ContentItem } from "@/components/workspace/content-panels";
import { NeedsAttention } from "@/components/workspace/needs-attention";

const results = [{ check: "Tone", status: "blocker" as const, note: "Too loud" }];
const item = { id: "p1", title: "Oak", channel: "FACEBOOK_POST", status: "DRAFT_REVIEW", brief: null, latest: { version: 3, check: { overall: "BLOCKER", results }, review: null } } as unknown as ContentItem;
const box = (perms: string[], decides: boolean) => render(<NextStep base="/b" item={item} noVideo={false} perms={perms} onEdit={() => {}} decides={decides} />).container.textContent;
const DECIDE = "The quality check found problems (listed below). Decide: approve it anyway, request changes or reject it.";
afterEach(cleanup);

describe("the next step on a blocked draft", () => {
  it("tells an approver who can't edit to decide, with the way there", () => {
    expect(box(["content.approve", "rules.approve"], true)).toContain(DECIDE);
    expect(screen.getByRole("button", { name: "Go to approval" })).toBeTruthy();
    expect(screen.queryByText(/Your role can/)).toBeNull();
    cleanup();
    expect(box(["content.approve"], true)).toContain("Decide: request changes or reject it.");
  });
  it("keeps the text of people who can fix it, and of viewers", () => {
    expect(box(["content.approve", "rules.approve", "content.create", "agents.run"], true)).toContain("The quality check found problems to fix (listed below).");
    expect(screen.getByRole("button", { name: /Fix it yourself/ })).toBeTruthy();
    cleanup();
    expect(box([], false)).toContain("Your role can\u2019t do this step.");
  });
  it("does the same in the box of a draft out of rewrites", () => {
    const { container } = render(<NeedsAttention base="/b" itemId="p1" version={3} results={results as never} canRewrite={false} canEdit={false} decide="Decide: request changes or reject it." onEdit={() => {}} onChanged={() => {}} />);
    expect(container.textContent).toContain("Decide: request changes or reject it.");
    expect(container.textContent).not.toContain("Your role can");
    expect(screen.getByRole("button", { name: "Go to approval" })).toBeTruthy();
  });
});
