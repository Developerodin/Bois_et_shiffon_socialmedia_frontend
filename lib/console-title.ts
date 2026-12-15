import type { Metadata } from "next";
import { getShell } from "@/lib/server-fetch";

/**
 * A console page's tab title, for a platform admin only: `export const generateMetadata = consoleTitle("People")`.
 * Next sends a page's metadata even when the layout above it answers 404, so a plain `metadata` export would name the
 * console in anyone's tab. Every page under app/(console)/admin uses this (tests/console-title.test.ts).
 */
export const consoleTitle = (title: string) => async (): Promise<Metadata> => ((await getShell()).isPlatformAdmin ? { title } : {});
