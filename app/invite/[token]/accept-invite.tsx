"use client";

import { useEffect, useState } from "react";
import { AuthCard, AuthLink, PasswordFields, checkInviteCode, checkPasswords } from "@/components/auth/auth-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, authApi, errorMessage, type PublicInvitation } from "@/components/settings/api";
import { SignOutButton } from "@/components/workspace/sign-out-item";

type State =
  | { kind: "loading" }
  | { kind: "invalid"; reason?: string }
  | { kind: "error" }
  | { kind: "ready"; invite: PublicInvitation }
  | { kind: "done"; signedIn: boolean };

export function AcceptInvite({ token }: { token: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    authApi.invitation(token).then(
      (invite) => !cancelled && setState({ kind: "ready", invite }),
      (err: unknown) => {
        if (cancelled) return;
        // 409: the inviter can no longer give this role; the server says so.
        if (err instanceof ApiError && err.status === 409) setState({ kind: "invalid", reason: err.message });
        else setState(err instanceof ApiError && err.status === 404 ? { kind: "invalid" } : { kind: "error" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  if (state.kind === "loading") {
    return (
      <AuthCard title="Loading invitation…">
        <p className="text-sm text-muted-foreground" aria-busy="true">
          Checking your invitation link.
        </p>
      </AuthCard>
    );
  }

  if (state.kind === "invalid") {
    return (
      <AuthCard
        title="Invitation not valid"
        description={state.reason ?? "This invitation link is invalid, has expired, or has already been used. Ask the person who invited you for a new one."}
      >
        <AuthLink href="/login">Go to sign in</AuthLink>
      </AuthCard>
    );
  }

  if (state.kind === "error") {
    return (
      <AuthCard title="Something went wrong" description="We couldn't load this invitation.">
        <Button
          variant="outline"
          onClick={() => {
            setState({ kind: "loading" });
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </Button>
      </AuthCard>
    );
  }

  if (state.kind === "done" && state.signedIn) {
    return (
      <AuthCard title="You're in">
        <div className="space-y-4">
          <p role="status" className="text-sm text-foreground">
            Invitation accepted.
          </p>
          <AuthLink href="/">Open the workspace</AuthLink>
        </div>
      </AuthCard>
    );
  }

  if (state.kind === "done") {
    return (
      <AuthCard title="You're in">
        <div className="space-y-4">
          <p role="status" className="text-sm text-foreground">
            Invitation accepted. Sign in to get started.
          </p>
          <AuthLink href="/login?invited=1">Continue to sign in</AuthLink>
        </div>
      </AuthCard>
    );
  }

  const { invite } = state;
  // An existing account joins only while signed in as itself (the server refuses otherwise).
  const needsSignIn = invite.existingAccount && invite.signedIn !== "invitee";
  const signInHref = `/login?next=${encodeURIComponent(`/invite/${token}`)}`;

  async function sendCode() {
    setSending(true);
    setError(null);
    try {
      await authApi.sendCode(token);
      setCodeSent(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setState({ kind: "invalid" });
      else setError(errorMessage(err, "Couldn't send the code. Try again."));
    } finally {
      setSending(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!invite.existingAccount) {
      // A mistyped code is caught here, so it doesn't use up one of the code's tries on the server.
      const problem = checkPasswords(password, confirm) ?? checkInviteCode(code);
      if (problem) {
        setError(problem);
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      await authApi.accept(
        invite.existingAccount ? { token } : { token, name: name.trim() || undefined, password, code: code.trim() },
      );
      setState({ kind: "done", signedIn: invite.existingAccount });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setState({ kind: "invalid" });
      // The session changed since the page loaded: show the sign-in step for the account it now finds.
      else if (err instanceof ApiError && (err.code === "invitation.signInRequired" || err.code === "invitation.wrongAccount")) {
        setState({ kind: "ready", invite: { ...invite, signedIn: err.code === "invitation.wrongAccount" ? "other" : null } });
        setBusy(false);
      }
      else setError(errorMessage(err, "Couldn't accept the invitation. Try again."));
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title={`Join ${invite.projectName ?? invite.workspaceName}`}
      description={
        <>
          You&apos;ve been invited as <span className="text-foreground">{invite.roleName}</span>{" "}
          {invite.projectName ? <>on {invite.projectName} in {invite.workspaceName} </> : null}
          using <span className="text-foreground">{invite.email}</span>.
        </>
      }
    >
      {needsSignIn ? (
        <div className="space-y-4">
          {invite.signedIn === "other" ? (
            <p className="text-sm text-foreground">You&apos;re signed in with another account.</p>
          ) : null}
          <p className="text-sm text-muted-foreground">
            You already have an account. Sign in as <span className="text-foreground">{invite.email}</span> to accept,
            and you&apos;ll come back here.
          </p>
          {invite.signedIn === "other" ? (
            <SignOutButton
              redirectTo={signInHref}
              className={buttonVariants({ className: "h-11 w-full" })}
            />
          ) : (
            <AuthLink href={signInHref}>Sign in as {invite.email} to accept</AuthLink>
          )}
        </div>
      ) : (
      <form onSubmit={submit} className="space-y-4">
        {invite.existingAccount ? (
          <p className="text-sm text-muted-foreground">
            You&apos;re signed in as {invite.email}. Accept to add this workspace to your account.
          </p>
        ) : (
          <>
            <label className="block text-sm">
              <span className="text-muted-foreground">Your name</span>
              <Input
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 h-11"
              />
            </label>
            <PasswordFields
              password={password}
              confirm={confirm}
              onPassword={setPassword}
              onConfirm={setConfirm}
            />
            {/* The server needs proof this is the invited inbox before it sets a password. */}
            <div className="space-y-1.5 text-sm">
              <label htmlFor="invite-code" className="text-muted-foreground">
                Code from your email
              </label>
              <div className="flex gap-2">
                <Input
                  id="invite-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  // Digits only, at most 6: a pasted " 123456" or "123 456" keeps all six (maxLength would cut it).
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="h-11"
                />
                <Button type="button" variant="outline" className="h-11 shrink-0" disabled={sending} onClick={sendCode}>
                  {sending ? "Sending…" : codeSent ? "Send again" : "Email me a code"}
                </Button>
              </div>
              {codeSent ? (
                <p role="status" className="text-muted-foreground">
                  We sent a code to {invite.email}. It expires in 10 minutes.
                </p>
              ) : null}
            </div>
          </>
        )}
        <p aria-live="polite" className="text-sm text-destructive empty:hidden">
          {error}
        </p>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Accepting…" : invite.existingAccount ? "Accept invitation" : "Create account & join"}
        </Button>
      </form>
      )}
    </AuthCard>
  );
}
