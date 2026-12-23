import { CLIENT_TAG, isOffline, NetworkError, type SendInit } from "@/lib/net";

/**
 * `send` (lib/net.ts) for a write whose bytes are counted as they leave: fetch can't report that, so this one call uses
 * XMLHttpRequest. Otherwise the same as `send`: X-Client, the page's own cookies, the time limit, the same errors for
 * offline, too slow, unreachable and a server page without a message, and sent once, never again.
 * `onPercent`: the whole percent of the bytes sent, 100 once all of them are; never called when the browser doesn't
 * know the size. ponytail: `signal` is ignored; no upload is cancelled today (xhr.abort() on it when one is).
 */
export function sendUpload(url: string, init: SendInit, onPercent: (percent: number) => void): Promise<Response> {
  if (isOffline()) return Promise.reject(new NetworkError("offline"));
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(init.method ?? "POST", url);
    const headers = new Headers(init.headers);
    headers.set("X-Client", CLIENT_TAG);
    headers.forEach((v, k) => xhr.setRequestHeader(k, v));
    xhr.timeout = init.timeoutMs ?? 30_000; // send's own default
    const sent = (e: ProgressEvent) => {
      if (e.lengthComputable && e.total > 0) onPercent(Math.floor((e.loaded / e.total) * 100));
    };
    xhr.upload.onprogress = sent;
    xhr.upload.onload = sent;
    xhr.ontimeout = () => reject(new NetworkError("timeout"));
    xhr.onerror = () => reject(new NetworkError(isOffline() ? "offline" : "unreachable"));
    xhr.onload = () => {
      const type = xhr.getResponseHeader("content-type");
      if (xhr.status >= 500 && !type?.includes("json")) return reject(new NetworkError("server-down"));
      // A 204 takes no body, not even an empty one.
      resolve(new Response(xhr.status === 204 ? null : xhr.responseText, { status: xhr.status, headers: type ? { "content-type": type } : {} }));
    };
    xhr.send(init.body as XMLHttpRequestBodyInit);
  });
}
