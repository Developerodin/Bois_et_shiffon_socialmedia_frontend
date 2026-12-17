"use client";

import { useEffect } from "react";
import { keepPush } from "@/lib/push";

/** Keeps this browser's push subscription the signed-in person's own (lib/push.ts). Renders nothing. */
export function PushKeeper({ userId }: { userId: string }) {
  useEffect(() => void keepPush(userId), [userId]);
  return null;
}
