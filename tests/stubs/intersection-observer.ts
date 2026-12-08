/**
 * jsdom has no IntersectionObserver (and no layout). A stub the tests drive by hand: install it with
 * `vi.stubGlobal("IntersectionObserver", StubIntersectionObserver)`, then `StubIntersectionObserver.last().trigger(...)`.
 * Positions come from what the test sets on the elements (getBoundingClientRect), never from the stub.
 */
export class StubIntersectionObserver {
  static instances: StubIntersectionObserver[] = [];
  static last(): StubIntersectionObserver {
    const io = StubIntersectionObserver.instances.at(-1);
    if (!io) throw new Error("No IntersectionObserver was created");
    return io;
  }
  static reset(): void {
    StubIntersectionObserver.instances = [];
  }

  readonly root: Element | Document | null;
  readonly rootMargin: string;
  readonly thresholds: readonly number[];
  readonly targets = new Set<Element>();
  disconnected = false;

  constructor(private readonly callback: IntersectionObserverCallback, options: IntersectionObserverInit = {}) {
    this.root = options.root ?? null;
    this.rootMargin = options.rootMargin ?? "0px";
    this.thresholds = Array.isArray(options.threshold) ? options.threshold : [options.threshold ?? 0];
    StubIntersectionObserver.instances.push(this);
  }

  observe(el: Element): void {
    this.targets.add(el);
  }
  unobserve(el: Element): void {
    this.targets.delete(el);
  }
  disconnect(): void {
    this.targets.clear();
    this.disconnected = true;
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  /** Report entries to the callback, as the browser would on a crossing. `target` defaults to every observed element. */
  trigger(entries: Partial<IntersectionObserverEntry>[] = [{ isIntersecting: true }]): void {
    if (this.disconnected) return;
    const full = entries.flatMap((e) => (e.target ? [e] : [...this.targets].map((target) => ({ ...e, target }))));
    this.callback(full as IntersectionObserverEntry[], this as unknown as IntersectionObserver);
  }
}
