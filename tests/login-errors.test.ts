import { describe, expect, it, vi } from "vitest";

vi.mock("next-auth/react", () => ({ signIn: vi.fn(), getProviders: vi.fn(), getSession: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

import { loginMessage, offerSignOut, redirectErrorMessage } from "@/components/auth/login-form";
import { checkInviteCode } from "@/components/auth/auth-card";

describe("loginMessage", () => {
  it("maps a rate-limited credentials failure", () => {
    expect(loginMessage({ error: "CredentialsSignin", code: "rate_limited" })).toBe("Too many sign-in attempts. Wait 15 minutes and try again.");
  });
  it("maps an unavailable result", () => {
    expect(loginMessage({ error: "CredentialsSignin", code: "unavailable" })).toBe("We couldn't check your sign-in just now. Try again in a moment.");
  });
  it("treats a credentials failure with no known code as a wrong password", () => {
    expect(loginMessage({ error: "CredentialsSignin" })).toBe("Email or password is incorrect.");
    expect(loginMessage({ error: "CredentialsSignin", code: "credentials" })).toBe("Email or password is incorrect.");
  });
  it("does not call a server fault a wrong password", () => {
    expect(loginMessage({ error: "Configuration", code: "unavailable" })).toBe("We couldn't check your sign-in just now. Try again in a moment.");
    expect(loginMessage({ error: "Configuration" })).toBe("We couldn't check your sign-in just now. Try again in a moment.");
  });
  it("returns null when there is no error", () => {
    expect(loginMessage({ error: null })).toBeNull();
  });
});

describe("redirectErrorMessage (?error= from Auth.js)", () => {
  it("a refused Google link (Auth.js reports Configuration) says to sign out of the other account, not a wrong password", () => {
    const m = redirectErrorMessage("Configuration");
    expect(m).toMatch(/sign out/i);
    expect(m).not.toBe("Email or password is incorrect.");
  });
  it("an unknown error is a generic retry, never a wrong password", () => {
    expect(redirectErrorMessage("MissingCSRF")).toBe("Sign-in didn't complete. Try again.");
  });
  it("known errors keep their message", () => {
    expect(redirectErrorMessage("AccessDenied")).toBe("Google sign-in was cancelled or not allowed for this account.");
  });
  it("a suspended account has no message: the report form takes the fields' place", () => {
    expect(redirectErrorMessage("disabled")).toBeNull();
  });
  it("no error, no message", () => {
    expect(redirectErrorMessage(undefined)).toBeNull();
  });
  it("names inherited from Object.prototype are unknown errors, not messages", () => {
    for (const e of ["hasOwnProperty", "constructor", "__proto__", "toString"]) {
      expect(redirectErrorMessage(e)).toBe("Sign-in didn't complete. Try again.");
    }
  });
});

describe("offerSignOut", () => {
  it("offers to sign out when a sign-in error comes back while this browser still has a session", () => {
    expect(offerSignOut("Configuration", { user: { email: "other@example.com" } })).toBe(true);
  });
  it("not without a session (nothing to sign out of) or without an error (the form moves on instead)", () => {
    expect(offerSignOut("Configuration", null)).toBe(false);
    expect(offerSignOut("Configuration", {})).toBe(false);
    expect(offerSignOut(undefined, { user: { email: "me@example.com" } })).toBe(false);
  });
});

describe("checkInviteCode", () => {
  it("asks for the code when it's empty", () => {
    expect(checkInviteCode("  ")).toBe("Enter the code we emailed to you.");
  });
  it("refuses anything but 6 digits before it reaches the server", () => {
    for (const c of ["12345", "1234567", "12a456"]) expect(checkInviteCode(c)).toBe("Enter the 6-digit code from the email.");
  });
  it("accepts 6 digits, spaces around them ignored", () => {
    expect(checkInviteCode(" 123456 ")).toBeNull();
  });
});
