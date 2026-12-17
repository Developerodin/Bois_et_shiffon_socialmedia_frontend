import { vi } from "vitest";

/** A browser with push, in jsdom: its permission, its subscription and what our server was sent. */
export function pushBrowser({ permission = "default" as NotificationPermission, answer = "granted" as NotificationPermission, subscribed = "", listed = [] as string[], publicKey = "KEY" as string | null, get = 200 } = {}) {
  const sent: [string, unknown][] = [];
  const b = { permission, subscription: null as null | ReturnType<typeof make>, post: 200, hang: false, sent };
  const make = (endpoint: string) => ({ endpoint, toJSON: () => ({ keys: { p256dh: "P", auth: "A" } }), unsubscribe: vi.fn(async () => ((b.subscription = null), true)) });
  if (subscribed) b.subscription = make(subscribed);
  const ask = vi.fn(async () => (b.permission = answer));
  const subscribe = vi.fn(async (_: unknown) => (b.subscription = make("https://push/new")));
  const registration = { pushManager: { getSubscription: async () => b.subscription, subscribe } };
  const registerWorker = vi.fn(async () => registration);
  vi.stubGlobal("Notification", { get permission() { return b.permission; }, requestPermission: ask });
  vi.stubGlobal("PushManager", class {});
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: Promise.resolve(registration), register: registerWorker, getRegistration: async () => registration } });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (!String(url).endsWith("/me/push-subscriptions")) return json({ on: true });
    if (!init?.method || init.method === "GET") return json({ publicKey, endpoints: listed }, get);
    if (b.hang) return new Promise<Response>(() => {});
    sent.push([init.method, JSON.parse(String(init.body))]);
    return json({ ok: true }, init.method === "POST" ? b.post : 200);
  }));
  return Object.assign(b, { ask, subscribe, registerWorker });
}

export function noPushBrowser() {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
  localStorage.clear();
}
