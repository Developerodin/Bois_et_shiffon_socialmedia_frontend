// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ContentItem } from "@/components/workspace/content-panels";
import { DraftEditor } from "@/components/workspace/draft-editor";

/** The X editor asks once whether the account has X Premium (the real useJob), also when the answer is that nothing is known. */
const item = (channel: string) =>
  ({ id: "p1", title: "Oak", channel, status: "APPROVED", scheduledFor: null, latest: { version: 1, packageHash: "h", body: { hook: "", caption: "Oak.", hashtags: [], slides: [], script: [], pinTitle: "", altText: "" }, photoUrls: [] } }) as unknown as ContentItem;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([
  ["no X account", "X_POST", { x: { premium: null } }, 1],
  ["nothing about X (an older server)", "X_POST", {}, 1],
  ["X Premium", "X_POST", { x: { premium: true } }, 1],
  ["a post on another channel", "THREADS_POST", {}, 0],
])("reads the post at most once in a minute of editing: %s", async (name, channel, answer, reads) => {
  const url = `/b/content/${encodeURIComponent(name)}`;
  const fetched = vi.fn(async () => new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetched);
  render(<DraftEditor url={url} item={item(channel)} onSaved={() => {}} onCancel={() => {}} />);
  // A second at a time: inside one act React would show no answer until the minute is over.
  for (let s = 0; s < 60; s++) await act(() => vi.advanceTimersByTimeAsync(1_000));
  expect(fetched.mock.calls.filter((c) => String((c as unknown[])[0]).startsWith(url)).length).toBe(reads);
});
