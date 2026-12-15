import Link from "next/link";
import { Compass } from "lucide-react";
import { ErrorScreen } from "@/components/net/error-screen";
import { Button } from "@/components/ui/button";

/** A workspace or person that doesn't exist. Only a platform admin gets here: anyone else is stopped by the layout, above this. */
export default function ConsoleNotFound() {
  return (
    <ErrorScreen inline kind="not-found" icon={Compass} code="404" title="Nothing here." description="This workspace or person doesn’t exist, or was deleted.">
      <Button asChild>
        <Link href="/admin">Back to the console</Link>
      </Button>
    </ErrorScreen>
  );
}
