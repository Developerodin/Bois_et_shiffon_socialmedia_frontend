import type { ReactNode } from "react";
import Link from "next/link";

/** A view without its website, site or ad account: why (`children`), and where it is chosen. Connections opens the choice from `?pick=`. */
export function ChooseInConnections({ pick, canManage, children }: { pick: "GOOGLE" | "META_ADS" | "GOOGLE_ADS"; canManage: boolean; children: ReactNode }) {
  return (
    <p className="text-sm text-muted-foreground">
      {children}{" "}
      {canManage ? <Link href={`/connections?pick=${pick}`} className="font-medium text-foreground underline underline-offset-2">Choose it in Connections</Link> : "Ask a workspace owner to choose it in Connections."}
    </p>
  );
}
