import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { approvalSummary, dateText, DateTimeField } from "@/components/workspace/post-date-field";

// Owner, 2026-12-04: the brand's time first, the viewer's own beside it when their clock reads differently.
describe("a post's date in both zones", () => {
  it("dateText adds the viewer's time when it differs, nothing when it doesn't", () => {
    // 10:00 Paris on 9 Dec = 09:00Z = 14:30 in Kolkata.
    expect(dateText("2026-12-09T09:00:00Z", "Europe/Paris", "Asia/Kolkata")).toMatch(/10:00 \(Paris time; 14:30 your time\)$/);
    expect(dateText("2026-12-09T09:00:00Z", "Europe/Paris", "Europe/Berlin")).toMatch(/10:00 \(Paris time\)$/);
    expect(dateText("2026-12-09T09:00:00Z", "Europe/Paris")).toMatch(/10:00 \(Paris time\)$/);
  });
  it("the approver's line too; an unset zone reads as UTC", () => {
    expect(approvalSummary(2, { scheduledFor: "2026-12-09T09:00:00Z", date: { timeZone: "Europe/Paris" } }, "Asia/Kolkata")).toMatch(/10:00 \(Paris time; 14:30 your time\)\.$/);
    expect(approvalSummary(2, { scheduledFor: "2026-12-09T09:00:00Z", date: { timeZone: null } }, "UTC")).toMatch(/09:00 \(UTC time\)\.$/);
    expect(approvalSummary(2, { scheduledFor: "2026-12-09T09:00:00Z", date: {} }, "UTC")).toMatch(/09:00 \(UTC time\)\.$/);
  });
  it("the date field hints the viewer's time under a typed brand time", () => {
    const field = (viewer: string) =>
      renderToStaticMarkup(createElement(DateTimeField, { id: "d", label: "When", value: "2026-12-09T10:00", onChange: () => undefined, zone: "Europe/Paris", viewer }));
    expect(field("Asia/Kolkata")).toContain("= 14:30 your time");
    expect(field("Europe/Berlin")).not.toContain("your time");
  });
});
