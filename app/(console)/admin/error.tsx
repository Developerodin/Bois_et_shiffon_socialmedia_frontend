"use client";

import PageError from "../../error";

/** A console page failed to render: show the error inside the console so the sidebar, top bar and Sign out stay. */
export default function ConsoleError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <PageError {...props} inline />;
}
