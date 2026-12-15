/**
 * Whether the docked chat column is hidden. A cookie, so the shell layout reads it on the server and the first paint is
 * already right (no column sliding out on load). Per browser, not per account: a layout preference, like the sidebar's
 * collapse. Its own module because the server can't read a constant out of a "use client" file.
 */
export const HIDDEN_COOKIE = "bc.assistant.hidden";
