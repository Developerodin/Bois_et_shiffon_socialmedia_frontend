"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { request } from "@/components/settings/api";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

/** "Email me the weekly digest" in the account menu (flag `digest`). */
export const DigestEmailItem = () => <OwnSettingItem url="/api/v1/me/digest-email" field="email" label="Email me the weekly digest" />;

/** "Tell me when a connection or sync fails" in the account menu: for every business the person is in, and only for them. */
export const ProblemNoticesItem = () => <OwnSettingItem url="/api/v1/me/problem-notices" field="on" label="Tell me when a connection or sync fails" />;

/**
 * A person's own on/off setting in the account menu. Reads it when the menu opens (the item mounts then) and flips it
 * on select; the menu stays open so the tick shows the new state.
 */
function OwnSettingItem<K extends string>({ url, field, label }: { url: string; field: K; label: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    request<Record<K, boolean>>(url).then(
      (r) => live && setOn(r[field]),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [url, field]);
  return (
    <DropdownMenuItem
      role="menuitemcheckbox"
      aria-checked={!!on}
      disabled={on === null}
      onSelect={(e) => {
        e.preventDefault();
        const next = !on;
        setOn(next);
        request<Record<K, boolean>>(url, { method: "PUT", body: JSON.stringify({ [field]: next }) }).then(
          (r) => setOn(r[field]),
          () => setOn(!next),
        );
      }}
    >
      <Check aria-hidden="true" className={on ? "" : "invisible"} /> {label}
    </DropdownMenuItem>
  );
}
