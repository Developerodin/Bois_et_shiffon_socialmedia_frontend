// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/shell/brand-zone", () => ({ useBrandTimes: () => ({ zones: { base: null, viewer: "UTC" } }) }));

import { settingsApi, type Invitation } from "@/components/settings/api";
import { InvitationsTab } from "@/components/settings/invitations-tab";
import { SaveRow } from "@/components/settings/shared";

afterEach(cleanup);

/** A live region added together with its words is often not read: it must be there first. */
describe("status regions are mounted before their words", () => {
  it("SaveRow: the same element, empty and out of sight, then the saved line", () => {
    const row = (note: { ok: boolean; text: string } | null) => (
      <SaveRow label="Save" onSave={() => {}} saving={false} canSave showWhy={false} why="" whyId="w" note={note} />
    );
    const { rerender } = render(row(null));
    const status = screen.getByRole("status");
    expect([status.textContent, status.className]).toEqual(["", "sr-only"]);
    rerender(row({ ok: true, text: "Saved." }));
    expect(screen.getByRole("status")).toBe(status);
    expect([status.textContent, status.className]).toEqual(["Saved.", "text-sm text-muted-foreground"]);
    rerender(row({ ok: false, text: "No." }));
    expect(screen.getByRole("alert").textContent).toBe("No.");
    expect(status.textContent).toBe("");
  });

  it("Invitations: a revoke is said, and the focus goes to the next row", async () => {
    const inv = (id: string): Invitation => ({ id, email: `${id}@x.test`, role: { id: "m", name: "Member" }, project: null, status: "PENDING", createdAt: "2026-12-01T00:00:00Z", expiresAt: "2026-12-20T00:00:00Z", acceptedAt: null, revokedAt: null, invitedBy: null, emailStatus: null } as Invitation);
    vi.spyOn(settingsApi, "invitations").mockResolvedValue({ invitations: [inv("ann"), inv("ben")], page: 1, pageSize: 50, total: 2, counts: { ALL: 2, PENDING: 2, ACCEPTED: 0, EXPIRED: 0, REVOKED: 0, REPLACED: 0 } });
    vi.spyOn(settingsApi, "revokeInvitation").mockResolvedValue(undefined as never);
    render(<InvitationsTab workspaceId="w" can={new Set()} roles={[]} />);
    const revoke = (await screen.findAllByRole("button", { name: "Revoke the invitation to ann@x.test" }))[0]!;
    revoke.focus();
    fireEvent.click(revoke);
    fireEvent.click(await screen.findByRole("button", { name: "Revoke" }));
    await waitFor(() => expect(screen.getAllByRole("status").map((s) => s.textContent)).toContain("The invitation to ann@x.test was revoked."));
    await waitFor(() => expect(document.activeElement?.getAttribute("aria-label")).toBe("Resend the invitation to ben@x.test"));
  });
});
