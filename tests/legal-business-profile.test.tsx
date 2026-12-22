// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ notFound: vi.fn() }));

import DataDeletionPage from "@/app/data-deletion/page";
import PrivacyPage from "@/app/privacy/page";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});
const text = (Page: () => React.ReactNode) => render(<>{Page()}</>).container.textContent ?? "";

describe("the legal pages' Business Profile lines", () => {
  it("say nothing of the reviews copy while the reviews flag is off", () => {
    vi.stubEnv("WEB_FEATURES", "");
    expect(text(PrivacyPage)).not.toContain("Google Business Profile: the reviews");
    cleanup();
    const t = text(DataDeletionPage);
    expect(t).not.toContain("If you wrote a Google review");
    expect(t).toContain("connected accounts, and any customer records");
  });
  it("describe the copy, the 28 days of numbers and the deletion once it is on", () => {
    vi.stubEnv("WEB_FEATURES", "reviews");
    const p = text(PrivacyPage);
    for (const s of ["without the reviewer’s name or words", "daily numbers of the last 28 days", "deleted within 30 days of the review’s last change"]) expect(p).toContain(s);
    cleanup();
    const d = text(DataDeletionPage);
    expect(d).toContain("connected accounts, the ratings and dates of your recent Google reviews and the daily Business Profile numbers, and any customer records");
    expect(d).toContain("We don’t store your name or what you wrote in a Google review.");
  });
});
