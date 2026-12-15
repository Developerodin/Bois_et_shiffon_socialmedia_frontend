"use client";

import { useEffect, useRef } from "react";
import { Notice } from "@/components/ui/notice";

/** Why the dates can't be used. Takes focus when the page opens with it, so it is read out before the form. */
export function RangeProblem({ id, children }: { id: string; children: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), [children]);
  return (
    <div ref={ref} id={id} tabIndex={-1} className="rounded-inset focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Notice tone="error" announce={false}>
        {children}
      </Notice>
    </div>
  );
}
