"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { TriangleAlert, WifiOff } from "lucide-react";
import { ErrorScreen } from "@/components/net/error-screen";
import { Button } from "@/components/ui/button";
import { isOffline } from "@/lib/net";

/** A page failed to render. Offline gets its own words and retries by itself once the connection is back. */
/** `inline` is passed by the error pages of (shell) and (console)/admin, so the failure renders inside their frame; Next itself never sets it. */
export default function PageError({ error, reset, inline }: { error: Error & { digest?: string }; reset: () => void; inline?: boolean }) {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    console.error(error);
    setOffline(isOffline());
    const back = () => reset();
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [error, reset]);

  // A tab left open across a release asks for code files that are gone: only a full load gets the new ones.
  const retry = error.name === "ChunkLoadError" ? () => location.reload() : reset;

  return offline ? (
    <ErrorScreen inline={inline} icon={WifiOff} code="Offline" title="You’re offline." description="This page needs a connection. It loads again by itself as soon as you’re back.">
      <Button onClick={reset}>Try again</Button>
    </ErrorScreen>
  ) : (
    <ErrorScreen
      inline={inline}
      icon={TriangleAlert}
      code="Error"
      title="This page didn’t load."
      description="Something went wrong on our side. Try again; if it keeps happening, send us the reference below."
      reference={error.digest}
    >
      <Button onClick={retry}>Try again</Button>
      <Button variant="outline" asChild>
        <Link href="/">Go to your workspace</Link>
      </Button>
    </ErrorScreen>
  );
}
