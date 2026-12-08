/** What the chat shows after Undo: the old thread, unless the business changed meanwhile (then leave the new one alone). */
export function restoreThread<T extends { base: string }>(current: T | null, prev: T): T | null {
  return current?.base === prev.base ? prev : current;
}

/**
 * New conversation only starts a thread on this screen: the server keeps no thread until its first message, so a reload
 * would load the old one again as "latest". The closed thread's id is kept per business so a reload opens an empty chat
 * instead. Once a message is sent, the server's latest is the new thread and this no longer matters. One id per
 * business (the last closed); localStorage failures (private mode, full) only lose this, never the chat.
 */
const closedKey = (base: string) => `chat.closed:${base}`;

export function closeThread(base: string, id: string): void {
  try {
    localStorage.setItem(closedKey(base), id);
  } catch {
    // Storage unavailable: a reload shows the old thread, as before.
  }
}

/** Undo: the thread is open again, unless a newer close replaced it. */
export function reopenThread(base: string, id: string): void {
  try {
    if (localStorage.getItem(closedKey(base)) === id) localStorage.removeItem(closedKey(base));
  } catch {
    // Storage unavailable: nothing was kept.
  }
}

export function isClosedThread(base: string, id: string): boolean {
  try {
    return localStorage.getItem(closedKey(base)) === id;
  } catch {
    return false;
  }
}
