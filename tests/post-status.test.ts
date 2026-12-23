import { expect, it } from "vitest";
import type { ContentItem } from "@/components/workspace/content-panels";
import { statusText } from "@/lib/post-status";

const blocked = (over: object = {}) => ({ status: "DRAFT_REVIEW", latest: { check: { overall: "BLOCKER" } }, ...over }) as unknown as ContentItem;

it("a blocked draft needs fixes, or attention once the agents have given up on it; a failed publish comes first", () => {
  expect(statusText(blocked())).toBe("Needs fixes");
  expect(statusText(blocked({ needsAttention: { attempts: 3 } }))).toBe("Needs attention");
  expect(statusText(blocked({ publishIssue: "FAILED" }))).toBe("Not posted");
});
