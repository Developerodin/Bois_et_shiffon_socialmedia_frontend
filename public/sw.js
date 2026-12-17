// The site's service worker: shows workflow push notifications and opens their workflow (lib/push.ts registers it).
// No fetch handler and no cache, so it can never serve an old page. Sender: the server's server/notifications/web-push.ts.
const ID = /^[A-Za-z0-9_-]{1,64}$/; // as WORKFLOW_ID in lib/workflow-progress.ts
const isId = (v) => typeof v === "string" && ID.test(v);

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data.json() ?? {};
  } catch {
    // no payload, or one we can't read: a push must still show something, or the browser ends the subscription
  }
  const { title, workspace, brand, workflow } = message;
  event.waitUntil(
    self.registration.showNotification(typeof title === "string" && title ? title.slice(0, 200) : "A workflow needs your attention", {
      icon: "/icon.png",
      data: { workspace, brand, workflow },
      // A newer message about the same workflow takes the older one's place, and alerts again.
      ...(isId(workflow) ? { tag: workflow, renotify: true } : {}),
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // The address is built here from checked ids; a push never names one.
  const { workspace, brand, workflow } = event.notification.data ?? {};
  const url = [workspace, brand, workflow].every(isId) ? `/open?workspace=${workspace}&brand=${brand}&workflow=${workflow}` : "/calendar";
  event.waitUntil(self.clients.openWindow(url));
});
