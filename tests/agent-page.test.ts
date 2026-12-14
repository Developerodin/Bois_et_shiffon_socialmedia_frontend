import { describe, expect, it, vi } from "vitest";

const redirect = vi.hoisted(() => vi.fn((to: string) => { throw new Error(`redirect:${to}`); }));
vi.mock("next/navigation", () => ({ redirect, notFound: () => { throw new Error("notFound"); } }));

import AgentPage from "@/app/(shell)/agents/[agent]/page";

const open = (agent: string) => AgentPage({ params: Promise.resolve({ agent }) });

describe("/agents/[agent]", () => {
  it("sends the removed Pulse (Finance) agent's old link to the Overview", async () => {
    await expect(open("pulse")).rejects.toThrow("redirect:/");
  });
  it("still says Page not found for an unknown agent", async () => {
    await expect(open("nobody")).rejects.toThrow("notFound");
  });
});
