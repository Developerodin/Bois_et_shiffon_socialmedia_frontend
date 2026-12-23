/**
 * An upload's XMLHttpRequest the tests drive by hand: install it with `vi.stubGlobal("XMLHttpRequest", StubXhr)`, then
 * `StubXhr.last().progress(...)`, `.answer(...)` or `.fail()`.
 */
export class StubXhr {
  static sent: StubXhr[] = [];
  static last(): StubXhr {
    const x = StubXhr.sent.at(-1);
    if (!x) throw new Error("No upload was sent");
    return x;
  }

  method = "";
  url = "";
  body: unknown = undefined;
  headers: Record<string, string> = {};
  timeout = 0;
  withCredentials = false;
  status = 0;
  responseText = "";
  private type: string | null = null;
  upload: { onprogress?: (e: unknown) => void; onload?: (e: unknown) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  ontimeout?: () => void;

  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(k: string, v: string) {
    this.headers[k.toLowerCase()] = v;
  }
  getResponseHeader(k: string) {
    return k.toLowerCase() === "content-type" ? this.type : null;
  }
  send(body: unknown) {
    this.body = body;
    StubXhr.sent.push(this);
  }

  progress(loaded: number, total: number, lengthComputable = true) {
    this.upload.onprogress?.({ loaded, total, lengthComputable });
  }
  /** All bytes sent; the server still has to answer. */
  sentAll(total: number, lengthComputable = true) {
    this.upload.onload?.({ loaded: total, total, lengthComputable });
  }
  answer(status: number, body: unknown, type: string | null = "application/json") {
    this.status = status;
    this.type = type;
    this.responseText = typeof body === "string" ? body : JSON.stringify(body);
    this.onload?.();
  }
  fail(how: "error" | "timeout" = "error") {
    (how === "error" ? this.onerror : this.ontimeout)?.();
  }
}
