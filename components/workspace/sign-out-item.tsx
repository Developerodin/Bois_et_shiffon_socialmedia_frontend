"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { signOut } from "next-auth/react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { guardedNavigate, releaseUnloadGuard, restoreUnloadGuard, withdrawAgreement } from "@/components/context/unsaved";
import { clearIdeasFilters } from "@/lib/ideas-filter";
import { forgetPushOnSignOut } from "@/lib/push";
import { clearAllRecent } from "@/lib/recent";

/**
 * Signing out, for every place that offers it. Auth.js's own client sign-out (POST /api/auth/signout, which clears
 * the session cookie, then /login). Two earlier versions failed: a <form> inside a menu never submitted (choosing
 * an item closes the menu and removes the form first), and the server action's cookie removal didn't stick.
 * What this browser remembered of what the person opened (Recent) and their Ideas filters go first: the next person
 * must not see them. Nor get their notifications: this browser's push is ended first (at most 1.5 s, lib/push.ts).
 */
const signOutNow = (onStart: () => void, onFail: () => void, redirectTo = "/login") =>
  guardedNavigate(() => {
    onStart();
    releaseUnloadGuard();
    clearAllRecent();
    clearIdeasFilters();
    void forgetPushOnSignOut().then(() => signOut({ redirectTo })).catch(() => {
      restoreUnloadGuard();
      withdrawAgreement();
      onFail();
    });
  });

/** "Sign out" in a dropdown menu. The menu stays open (preventDefault) until the page leaves. */
export function SignOutItem() {
  const [pending, setPending] = useState(false);
  return (
    <DropdownMenuItem
      className="text-destructive"
      disabled={pending}
      onSelect={(e) => {
        e.preventDefault();
        signOutNow(() => setPending(true), () => setPending(false));
      }}
    >
      <LogOut aria-hidden="true" /> {pending ? "Signing out…" : "Sign out"}
    </DropdownMenuItem>
  );
}

/** "Sign out" as a plain button (pages without a menu, such as /welcome). `redirectTo`: where to land (default /login). */
export function SignOutButton({ className, redirectTo }: { className?: string; redirectTo?: string }) {
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={pending}
      onClick={() => {
        signOutNow(() => setPending(true), () => setPending(false), redirectTo);
      }}
    >
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}
