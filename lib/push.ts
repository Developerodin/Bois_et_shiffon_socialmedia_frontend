import { ApiError, request } from "@/components/settings/api";
import { send } from "@/lib/net";

/**
 * This browser's workflow push notifications (worker: public/sw.js). The switch is per browser: on means the site may
 * notify, this browser is subscribed, and the server lists that subscription for the person signed in.
 */
const API = "/api/v1/me/push-subscriptions";
const OWNER = "push.owner"; // who turned it on here, for which subscription, and when the server last heard: { userId, endpoint, at }
const DAY_MS = 86_400_000;
const ASKED = "push.asked"; // the one-time offer was shown, or the switch used

/** `hidden`: this server has no push (no keys, or older). `unsupported`: e.g. an iPhone's ordinary tab. */
export type PushStatus = "hidden" | "unsupported" | "blocked" | "off" | "on";
export type PushState = { status: PushStatus; publicKey: string | null };

export const pushSupported = () => typeof window !== "undefined" && "Notification" in window && "PushManager" in window && "serviceWorker" in navigator;
const currentSubscription = async () => (pushSupported() ? ((await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null) : null);

// The signed-in person, as PushKeeper last said (it is in every signed-in frame), so the switch and the offer needn't be told.
let person: string | null = null;

function owner(): { userId?: string; endpoint?: string; at?: number } | null {
  try {
    return JSON.parse(localStorage.getItem(OWNER) ?? "null");
  } catch {
    return null;
  }
}
function forgetOwner() {
  try {
    localStorage.removeItem(OWNER);
  } catch {
    // storage blocked: nothing was remembered
  }
}

const remember = (userId: string, { endpoint }: PushSubscription) => localStorage.setItem(OWNER, JSON.stringify({ userId, endpoint, at: Date.now() }));
/**
 * The sign-in page was shown, so the last session ended: the next load registers this browser again. Without this, a
 * password reset (which ends what the server knew) would leave it quiet for up to a day.
 */
export function askAgainAfterSignIn() {
  const was = owner();
  if (was?.at) localStorage.setItem(OWNER, JSON.stringify({ ...was, at: undefined }));
}
const tellServer = (subscription: PushSubscription) =>
  request(API, { method: "POST", body: JSON.stringify({ endpoint: subscription.endpoint, ...subscription.toJSON().keys }) });

export async function readPush(): Promise<PushState> {
  const answer = await request<{ publicKey: string | null; endpoints: string[] }>(API).catch((e: unknown) => {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  });
  const publicKey = answer?.publicKey ?? null;
  if (!answer || !publicKey) return { status: "hidden", publicKey: null };
  if (!pushSupported()) return { status: "unsupported", publicKey };
  if (Notification.permission === "denied") return { status: "blocked", publicKey };
  const subscription = await currentSubscription();
  return { status: Notification.permission === "granted" && subscription && answer.endpoints.includes(subscription.endpoint) ? "on" : "off", publicKey };
}

/** From a click, with the key already loaded: browsers only show their prompt then. Throws when it couldn't be turned on. */
export async function turnOnPush(publicKey: string): Promise<PushStatus> {
  markAsked();
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  if (!person) throw new Error("Nobody is signed in");
  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  await (await pushManager.getSubscription())?.unsubscribe(); // it may have been made with another key
  const subscription = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  try {
    remember(person, subscription); // first: PushKeeper ends a subscription with no owner
    await tellServer(subscription);
  } catch (e) {
    // The server doesn't know it, so the switch must not read on.
    forgetOwner();
    await subscription.unsubscribe();
    throw e;
  }
  return "on";
}

/** Tells the server and ends the subscription here, together: either one alone stops the messages. */
export async function turnOffPush(): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  // send, not request: a 401 here (signing out of a suspended account) must not start its own trip to sign-in.
  const told = send(API, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: subscription.endpoint }), keepalive: true });
  const [server, here] = await Promise.allSettled([told, subscription.unsubscribe()]);
  if ((server.status === "rejected" || !server.value.ok) && (here.status === "rejected" || !here.value)) throw new Error("Couldn't turn notifications off");
  forgetOwner();
}

/** Signing out: the next person on this browser must not get these messages. Never holds the sign-out up for long. */
export const forgetPushOnSignOut = () =>
  Promise.race([turnOffPush().catch(() => undefined), new Promise<void>((resolve) => setTimeout(resolve, 1500))]);

/**
 * Once per load of a signed-in frame. Someone else's subscription (a session that expired, so no sign-out ran) is ended;
 * the person's own is registered again when the browser replaced it, or a day after the last time: the server stops
 * sending to a browser it hasn't heard from for as long as a session lasts. Otherwise no request.
 * shortcut: only a load counts, so a tab left open for a week stops getting messages until it is opened again.
 */
export async function keepPush(userId: string): Promise<void> {
  person = userId;
  try {
    const subscription = await currentSubscription();
    if (!subscription) return;
    const was = owner();
    if (was?.userId !== userId) {
      await subscription.unsubscribe();
      forgetOwner();
    } else if (was.endpoint !== subscription.endpoint || !was.at || Date.now() - was.at > DAY_MS) {
      await tellServer(subscription);
      remember(userId, subscription); // last, so a failed call is tried again
    }
  } catch {
    // tried again at the next load
  }
}

/** Whether the one-time offer may show here: the browser can, was never asked, and can remember that it was. */
export function mayOfferPush(): boolean {
  try {
    return pushSupported() && Notification.permission === "default" && localStorage.getItem(ASKED) === null;
  } catch {
    return false;
  }
}
/** False when this browser can't remember it: the offer is then not shown, since "once" couldn't be kept. */
export function markAsked(): boolean {
  try {
    localStorage.setItem(ASKED, "1");
    return localStorage.getItem(ASKED) === "1";
  } catch {
    return false;
  }
}
