// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const job = vi.hoisted(() => ({ data: null as unknown }));
vi.mock("@/components/workspace/use-job", async (original) => ({ ...(await original<object>()), useJob: () => ({ data: job.data, failed: false, slow: false, reload: async () => {} }) }));
vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandTimes: () => ({ zone: "UTC", zones: { brand: "UTC", viewer: "UTC" }, viewer: "UTC" }) }));

import { ReleasePanel } from "@/components/workspace/release-panel";
import { goesOutAccount } from "@/components/workspace/post-review/review-state";

const show = (over: object) => {
  job.data = {
    latestVersion: 1, approvalValid: true, approveRefusal: null, approvalBlockers: null, date: { timeZone: "UTC" },
    requirements: { provider: "META", needsImage: false, minImages: 0, maxImages: 10, needsVideo: false, needsBoard: false },
    accounts: [{ id: "a", displayName: "Page A" }], decisions: [], attempts: [], productIssues: [], campaign: null, ...over,
  };
  render(<ReleasePanel base="/b" id="p1" status="APPROVED" version={1} packageHash="h" qualityBlocked={false} perms={["publish.execute"]} onChanged={() => {}} />);
};
const publish = () => screen.getByRole("button", { name: "Publish now" }) as HTMLButtonElement;
afterEach(cleanup);

it("a copy whose own Page is broken doesn't start on the other Page, which has its own copy", () => {
  show({ plannedConnectionId: "b", copyFor: { account: "Page B", draftOnly: false, ready: false } });
  expect(screen.getByText(/This post is for Page B, which needs reconnecting/)).toBeTruthy();
  expect(publish().disabled).toBe(true);
  expect(screen.getByText("Choose the account to post from.")).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: "Page A" }));
  expect(publish().disabled).toBe(false);
});

it("any other post starts on its account as before", () => {
  show({});
  expect(screen.getByText("Page A")).toBeTruthy();
  expect(publish().disabled).toBe(false);
});

it("the header names the copy's account, until someone schedules it on one anyway", () => {
  const r = (copyFor: object, account: string | null = null) => ({ latestVersion: 1, approvalValid: false, decisions: [], goesOut: { channel: "Facebook", account }, copyFor }) as never;
  expect(goesOutAccount(r({ account: null, draftOnly: true, ready: false }))).toBe("Draft only");
  expect(goesOutAccount(r({ account: "Page B", draftOnly: false, ready: false }))).toBe("Page B (needs reconnecting)");
  expect(goesOutAccount(r({ account: "Page A", draftOnly: false, ready: true }, "Page A"))).toBe("Page A");
  expect(goesOutAccount(r({ account: null, draftOnly: true, ready: false }), "PUBLISHED")).toBeNull();
});
