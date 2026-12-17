import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

/** public/sw.js, run in a stand-in for a service worker's scope. */
function worker() {
  const on: Record<string, (event: object) => void> = {};
  const self = {
    addEventListener: (type: string, f: (event: object) => void) => void (on[type] = f),
    skipWaiting: vi.fn(),
    registration: { showNotification: vi.fn(async (..._: [string, { tag?: string; data: object }]) => {}) },
    clients: { openWindow: vi.fn(async (_: string) => {}) },
  };
  new Function("self", readFileSync("public/sw.js", "utf8"))(self);
  return {
    push: (data: unknown) => {
      on.push!({ data, waitUntil: () => {} });
      expect(self.registration.showNotification).toHaveBeenCalledTimes(1); // whatever arrives, one is shown
      return self.registration.showNotification.mock.calls[0]!;
    },
    click: (data: unknown) => {
      const close = vi.fn();
      on.notificationclick!({ notification: { data, close }, waitUntil: () => {} });
      expect(close).toHaveBeenCalled();
      return self.clients.openWindow.mock.calls[0]![0];
    },
  };
}
const json = (body: string) => ({ json: () => JSON.parse(body) });
const ids = { workspace: "w1", brand: "b1", workflow: "wf1" };

describe("a push", () => {
  it("shows its text, replacing the workflow's last one", () => {
    const [title, options] = worker().push(json(JSON.stringify({ title: "Oak: a plan is waiting for your approval", ...ids })));
    expect(title).toBe("Oak: a plan is waiting for your approval");
    expect(options).toEqual({ icon: "/icon.png", data: ids, tag: "wf1", renotify: true });
  });

  it("with a broken, empty or strange payload still shows a notification, with no tag", () => {
    for (const data of [null, json("{nope"), json("null"), json("5"), json('{"title":7,"workflow":"a b"}')]) {
      const [title, options] = worker().push(data);
      expect(title).toBe("A workflow needs your attention");
      expect(options).not.toHaveProperty("tag");
    }
  });
});

describe("a click", () => {
  it("opens the workflow's link", () => expect(worker().click(ids)).toBe("/open?workspace=w1&brand=b1&workflow=wf1"));

  it("opens the calendar for ids that aren't ours, and never an address from the payload", () => {
    for (const data of [null, {}, { ...ids, brand: "../x" }, { ...ids, workflow: "a&b=1" }, { ...ids, workspace: 5 }, { url: "https://evil.example" }]) expect(worker().click(data)).toBe("/calendar");
    expect(worker().click({ ...ids, url: "https://evil.example" })).toBe("/open?workspace=w1&brand=b1&workflow=wf1");
  });
});
