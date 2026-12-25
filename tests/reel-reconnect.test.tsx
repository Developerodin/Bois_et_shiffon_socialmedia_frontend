// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/components/workspace/use-job", async (orig) => ({ ...(await orig<object>()), fetchShared: async () => null, useJob: () => ({ data: [{ provider: "INSTAGRAM", status: "EXPIRED", displayName: "oak" }], failed: false }) }));
vi.mock("@/components/workspace/release-panel", async (orig) => ({ ...(await orig<object>()), ReleasePanel: () => null }));

import { PublishStep } from "@/components/reels/publish-step";

afterEach(cleanup);
const detail = { videoUrl: "https://x.test/v.mp4", item: { id: "r1", status: "APPROVED", currentVersion: 1 }, checks: null } as unknown as ComponentProps<typeof PublishStep>["detail"];
const show = (perms: string[]) => render(<PublishStep workspaceId="w" brandId="b" detail={detail} perms={perms} onChanged={() => {}} />);

it("a reel's Instagram that needs reconnecting: a link only for people who can connect", () => {
  show(["publish.execute"]);
  expect(document.body.textContent).toContain("Instagram needs reconnecting. Someone who manages connections needs to connect it.");
  expect(screen.queryByRole("link", { name: "Reconnect" })).toBeNull();
  cleanup();
  show(["publish.execute", "integrations.manage"]);
  expect(screen.getByRole("link", { name: "Reconnect" }).getAttribute("href")).toBe("/settings?tab=connections");
});
