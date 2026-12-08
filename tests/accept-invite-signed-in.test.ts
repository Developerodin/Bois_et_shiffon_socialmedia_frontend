// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const preview = vi.hoisted(() => ({ signedIn: null as "invitee" | "other" | null, existingAccount: true }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn(async () => {}) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) }));
vi.mock("@/components/settings/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/settings/api")>();
  return {
    ...real,
    authApi: {
      ...real.authApi,
      invitation: async () => ({ email: "marc@example.com", workspaceName: "W", projectName: null, roleName: "Member", expiresAt: "2026-12-12T00:00:00Z", ...preview }),
    },
  };
});

import { AcceptInvite } from "@/app/invite/[token]/accept-invite";

afterEach(cleanup);
const show = () => render(createElement(AcceptInvite, { token: "tok-1234567890" }));

describe("accepting into an existing account", () => {
  it("signed out: no Accept, a sign-in link that comes back here", async () => {
    Object.assign(preview, { signedIn: null, existingAccount: true });
    show();
    const link = await screen.findByRole("link", { name: "Sign in as marc@example.com to accept" });
    expect(link.getAttribute("href")).toBe("/login?next=%2Finvite%2Ftok-1234567890");
    expect(screen.queryByRole("button", { name: "Accept invitation" })).toBeNull();
  });

  it("signed in as someone else: says so and offers Sign out, no Accept", async () => {
    Object.assign(preview, { signedIn: "other", existingAccount: true });
    show();
    expect(await screen.findByText("You're signed in with another account.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept invitation" })).toBeNull();
  });

  it("signed in as the invitee: Accept", async () => {
    Object.assign(preview, { signedIn: "invitee", existingAccount: true });
    show();
    expect(await screen.findByRole("button", { name: "Accept invitation" })).toBeTruthy();
  });

  it("a new account still gets the account form, signed in or not", async () => {
    Object.assign(preview, { signedIn: "other", existingAccount: false });
    show();
    expect(await screen.findByRole("button", { name: "Create account & join" })).toBeTruthy();
  });
});
