// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { askAgainAfterSignIn, forgetPushOnSignOut, keepPush, readPush, turnOffPush, turnOnPush } from "@/lib/push";
import { noPushBrowser, pushBrowser } from "./push-fake";

afterEach(() => {
  noPushBrowser();
  vi.useRealTimers();
});
const owned = (endpoint: string, userId = "u1", at: number | undefined = Date.now()) => localStorage.setItem("push.owner", JSON.stringify({ userId, endpoint, at }));
const owner = () => JSON.parse(localStorage.getItem("push.owner") ?? "null");

describe("turning it on", () => {
  it("asks the browser, subscribes with the server's key and tells the server", async () => {
    const b = pushBrowser();
    await keepPush("u1");
    expect(b.ask).not.toHaveBeenCalled(); // only from the switch or the offer
    expect(await turnOnPush("KEY")).toBe("on");
    expect(b.registerWorker).toHaveBeenCalledWith("/sw.js");
    expect(b.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: "KEY" });
    expect(b.sent).toEqual([["POST", { endpoint: "https://push/new", p256dh: "P", auth: "A" }]]);
    expect(owner()).toEqual({ userId: "u1", endpoint: "https://push/new", at: expect.any(Number) });
    expect(localStorage.getItem("push.asked")).toBe("1");
  });

  it("replaces a subscription made with another key", async () => {
    const b = pushBrowser({ permission: "granted", subscribed: "https://push/old" });
    owned("https://push/old");
    await keepPush("u1");
    const old = b.subscription!;
    await turnOnPush("KEY");
    expect(old.unsubscribe).toHaveBeenCalled();
    expect(b.subscription!.endpoint).toBe("https://push/new");
  });

  it("subscribes nothing when the person says no, and ends the subscription when the server can't take it", async () => {
    const refused = pushBrowser({ answer: "denied" });
    await keepPush("u1");
    expect(await turnOnPush("KEY")).toBe("blocked");
    expect(refused.subscribe).not.toHaveBeenCalled();
    const b = pushBrowser();
    b.post = 500;
    await expect(turnOnPush("KEY")).rejects.toThrow();
    expect(b.subscription).toBeNull();
    expect(owner()).toBeNull();
  });
});

describe("what the switch reads", () => {
  it.each([
    ["on", { permission: "granted", subscribed: "https://push/a", listed: ["https://push/a"] }],
    ["off", { permission: "granted", subscribed: "https://push/a", listed: [] }], // sessions ended since
    ["off", {}],
    ["blocked", { permission: "denied" }],
    ["hidden", { publicKey: null }],
    ["hidden", { get: 404 }], // an older server
  ] as const)("%s", async (status, browser) => {
    pushBrowser(browser as Parameters<typeof pushBrowser>[0]);
    expect((await readPush()).status).toBe(status);
  });

  it("unsupported without a push manager", async () => {
    pushBrowser();
    Reflect.deleteProperty(window, "PushManager");
    expect((await readPush()).status).toBe("unsupported");
  });
});

describe("on every load (PushKeeper)", () => {
  it("ends someone else's subscription, or one with no owner", async () => {
    for (const whose of ["u2", null]) {
      const b = pushBrowser({ permission: "granted", subscribed: "https://push/a" });
      localStorage.clear();
      if (whose) owned("https://push/a", whose);
      await keepPush("u1");
      expect(b.subscription).toBeNull();
      expect(owner()).toBeNull();
      expect(b.sent).toEqual([]);
    }
  });

  it("registers again at once after the sign-in page was shown (a password reset ends what the server knew)", async () => {
    const b = pushBrowser({ permission: "granted", subscribed: "https://push/b" });
    askAgainAfterSignIn();
    expect(owner()).toBeNull(); // nothing turned on here: nothing is written
    owned("https://push/b");
    askAgainAfterSignIn();
    await keepPush("u1");
    expect(b.sent).toHaveLength(1);
    await keepPush("u1");
    expect(b.sent).toHaveLength(1);
  });

  it("does nothing for the person's own, and registers one the browser replaced, again next time if that fails", async () => {
    const b = pushBrowser({ permission: "granted", subscribed: "https://push/b" });
    owned("https://push/b");
    await keepPush("u1");
    expect(b.sent).toEqual([]);
    owned("https://push/a");
    b.post = 500;
    await keepPush("u1");
    expect(owner().endpoint).toBe("https://push/a");
    b.post = 200;
    await keepPush("u1");
    expect(owner().endpoint).toBe("https://push/b");
    expect(b.subscription).not.toBeNull();
  });
});

describe("a day later (PushKeeper)", () => {
  it.each([["25 hours ago", 25 * 3_600_000], ["a time never kept", Date.now()]])("registers its own once, last told %s", async (_when, ago) => {
    const b = pushBrowser({ permission: "granted", subscribed: "https://push/a" });
    owned("https://push/a", "u1", Date.now() - ago);
    await keepPush("u1");
    await keepPush("u1");
    expect(b.sent).toEqual([["POST", { endpoint: "https://push/a", p256dh: "P", auth: "A" }]]);
  });

  it("sends nothing again the same day", async () => {
    const b = pushBrowser({ permission: "granted", subscribed: "https://push/a" });
    owned("https://push/a", "u1", Date.now() - 23 * 3_600_000);
    await keepPush("u1");
    expect(b.sent).toEqual([]);
  });
});

describe("turning it off and signing out", () => {
  it("tells the server and ends the subscription", async () => {
    const b = pushBrowser({ permission: "granted", subscribed: "https://push/a" });
    owned("https://push/a");
    await turnOffPush();
    expect(b.sent).toEqual([["DELETE", { endpoint: "https://push/a" }]]);
    expect(b.subscription).toBeNull();
    expect(owner()).toBeNull();
  });

  it("a sign-out goes on after 1.5 s when the server hangs, with the subscription ended here", async () => {
    vi.useFakeTimers();
    const b = pushBrowser({ permission: "granted", subscribed: "https://push/a" });
    b.hang = true;
    let done = false;
    void forgetPushOnSignOut().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(1400);
    expect(done).toBe(false);
    expect(b.subscription).toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(true);
  });

  it("a sign-out with nothing subscribed, or in a browser without push, sends nothing and doesn't wait", async () => {
    const b = pushBrowser();
    await forgetPushOnSignOut();
    expect(b.sent).toEqual([]);
    noPushBrowser();
    await forgetPushOnSignOut();
  });
});
