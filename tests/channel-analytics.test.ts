import { describe, expect, it } from "vitest";
import { analyticsFor } from "@/lib/channel-analytics";

describe("analyticsFor", () => {
  it("reads the Facebook Page and Instagram on the Meta calendar, Instagram on its own and its formats", () => {
    expect(analyticsFor("meta")).toEqual(["facebook", "instagram"]);
    expect(analyticsFor("instagram")).toEqual(["instagram"]);
    expect(analyticsFor("INSTAGRAM_REEL")).toEqual(["instagram"]);
    expect(analyticsFor("FACEBOOK_POST")).toEqual(["facebook"]);
  });

  it("Pinterest, Threads, LinkedIn and X have no numbers here yet", () => {
    expect(analyticsFor("LINKEDIN_POST")).toBe("notYet");
    expect(analyticsFor("X_POST")).toBe("notYet");
    expect(analyticsFor("PINTEREST_PIN")).toBe("notYet");
    expect(analyticsFor("THREADS_POST")).toBe("notYet");
  });
});
