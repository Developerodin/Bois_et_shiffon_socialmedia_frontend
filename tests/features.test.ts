import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ notFound: vi.fn() }));
vi.mock("next/navigation", () => nav);

import { WEB_FEATURE_LIST, featureOn, featuresOn, requireFeature } from "@/lib/features";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("WEB_FEATURES", "");
  vi.stubEnv("WEB_FEATURE_WORKSPACES", "");
  // multi-account is on by default; off here so the other tests see only what they set.
  vi.stubEnv("WEB_FEATURES_OFF", "multi-account");
});
afterEach(() => vi.unstubAllEnvs());

describe("featureOn", () => {
  it("is off when nothing is set", () => {
    expect(featureOn("reels", "w1")).toBe(false);
  });

  it("opens a feature for everyone from WEB_FEATURES, trimming entries", () => {
    vi.stubEnv("WEB_FEATURES", " reels, photoshoot");
    expect(featureOn("reels", "w1")).toBe(true);
    expect(featureOn("photoshoot", null)).toBe(true);
    expect(featureOn("inbox", "w1")).toBe(false);
  });

  it("opens a feature for one workspace from WEB_FEATURE_WORKSPACES", () => {
    vi.stubEnv("WEB_FEATURE_WORKSPACES", "inbox:w1");
    expect(featureOn("inbox", "w1")).toBe(true);
    expect(featureOn("inbox", "w2")).toBe(false);
    expect(featureOn("inbox", null)).toBe(false);
  });

  it("multi-account is on by default, off only through WEB_FEATURES_OFF", () => {
    expect(featureOn("multi-account", "w1")).toBe(false);
    vi.stubEnv("WEB_FEATURES_OFF", "");
    expect(featureOn("multi-account", null)).toBe(true);
    expect(featuresOn("w1")).toEqual(["multi-account"]);
  });

  it("keeps reviews off by default, on only when named", () => {
    vi.stubEnv("WEB_FEATURES_OFF", "");
    expect(featureOn("reviews", "w1")).toBe(false);
    expect(featureOn("reviews", null)).toBe(false);
    vi.stubEnv("WEB_FEATURE_WORKSPACES", "reviews:w1");
    expect(featureOn("reviews", "w1")).toBe(true);
  });
});

describe("featuresOn", () => {
  it("lists the features that are on, in list order", () => {
    vi.stubEnv("WEB_FEATURES", "reels, inbox");
    expect(featuresOn("w1")).toEqual(["reels", "inbox"]);
  });

  it("ignores a misspelt flag", () => {
    vi.stubEnv("WEB_FEATURES", "reel");
    expect(featuresOn("w1")).toEqual([]);
  });

  it("scopes WEB_FEATURE_WORKSPACES to its workspace", () => {
    vi.stubEnv("WEB_FEATURE_WORKSPACES", "library:w1");
    expect(featuresOn("w1")).toEqual(["library"]);
    expect(featuresOn("w2")).toEqual([]);
    expect(featuresOn(null)).toEqual([]);
  });
});

describe("WEB_FEATURE_LIST", () => {
  it("features list includes tasks", () => {
    expect(WEB_FEATURE_LIST).toContain("tasks");
    vi.stubEnv("WEB_FEATURE_WORKSPACES", "tasks:w1");
    expect(featureOn("tasks", "w1")).toBe(true);
  });
});

describe("Phase 3 flags", () => {
  it("lists crm, blog and digest, each off until set", () => {
    for (const f of ["crm", "blog", "digest"] as const) {
      expect(WEB_FEATURE_LIST).toContain(f);
      expect(featureOn(f, "w1")).toBe(false);
    }
    vi.stubEnv("WEB_FEATURE_WORKSPACES", "crm:w1");
    expect(featuresOn("w1")).toEqual(["crm"]);
  });
});

describe("requireFeature", () => {
  it("calls notFound when the feature is off", () => {
    requireFeature("plans", "w1");
    expect(nav.notFound).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the feature is on", () => {
    vi.stubEnv("WEB_FEATURES", "plans");
    requireFeature("plans", "w1");
    expect(nav.notFound).not.toHaveBeenCalled();
  });
});
