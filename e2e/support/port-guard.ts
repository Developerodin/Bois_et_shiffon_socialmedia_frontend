import { test } from "@playwright/test";

/** True when `url` is on `port` (false for a missing or unparsable URL). */
export function onPort(url: string | undefined, port: number) {
  try {
    return new URL(url ?? "").port === String(port);
  } catch {
    return false;
  }
}

/**
 * Skips the spec file unless PLAYWRIGHT_BASE_URL is set and both it and the base URL are on `port`: the throwaway apps
 * started by hand (web 3900 / server 3901 on a throwaway database), never the dev servers on 3100/3101.
 */
export function requireThrowawayPort(port: number) {
  test.skip(!onPort(process.env.PLAYWRIGHT_BASE_URL, port), `Set PLAYWRIGHT_BASE_URL to the throwaway web app on port ${port}`);
  test.skip(({ baseURL }) => !onPort(baseURL, port), `The base URL must be the throwaway web app on port ${port}`);
}
