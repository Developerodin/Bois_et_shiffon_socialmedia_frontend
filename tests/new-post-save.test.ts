import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/components/settings/api";
import { asksPictures, closingNote, editOwn, emptyWritten, followShared, keepPictures, keysFor, newSaveIds, noPicturesNote, pictureRefusal, saveChannels, takeShortened, textFor, tickProblem, undoShortened, withPhotos, type Saved, type Unsure, type WrittenDraft } from "@/lib/new-post";
import type { PostTick } from "@/shared";

const draft = (over: Partial<WrittenDraft> = {}): WrittenDraft => ({ ...emptyWritten(), text: "Oak.", ...over });
const jpg = (...n: number[]) => n.map((i) => `w/b/${i}.jpg`);

describe("a channel's own pictures", () => {
  it("a picture added after a choice goes to the channel too", () => {
    const d = keepPictures(draft({ photos: ["w/b/1.jpg", "w/b/2.png"] }), "instagram", jpg(1));
    expect(keysFor(withPhotos(d, ["w/b/1.jpg", "w/b/2.png", "w/b/3.jpg"]), "instagram")).toEqual(jpg(1, 3));
  });
  it("the one it kept is swapped: the new one takes its place", () => {
    const d = keepPictures(draft({ photos: jpg(1, 2, 3, 4, 5) }), "x", jpg(1));
    expect(keysFor(withPhotos(d, jpg(6, 2, 3, 4, 5)), "x")).toEqual(jpg(6));
  });
  it("over its limit again, it is asked again", () => {
    const d = withPhotos(keepPictures(draft({ photos: jpg(1, 2, 3, 4, 5) }), "x", jpg(1, 2, 3, 4)), jpg(1, 2, 3, 4, 5, 6));
    expect(tickProblem(d, "x")).toMatch(/4/);
    expect(asksPictures(d, "x")).toBe(true);
  });
  it("a picture removed from the post and added again is a new one", () => {
    const d = keepPictures(draft({ photos: jpg(1, 2) }), "x", jpg(1));
    expect(keysFor(withPhotos(withPhotos(d, jpg(1)), jpg(1, 2)), "x")).toEqual(jpg(1, 2));
  });
  it("its last picture gone is said, for the channels that can do without", () => {
    const d = withPhotos(keepPictures(draft({ photos: jpg(1, 2) }), "x", jpg(1)), jpg(2));
    expect(noPicturesNote(d, ["facebook", "x"])).toBe("No picture goes to X: the ones left were taken off there.");
    expect(noPicturesNote(d, ["facebook"])).toBeNull();
    expect(noPicturesNote(draft(), ["x"])).toBeNull();
    expect(noPicturesNote(keepPictures(draft({ photos: jpg(1) }), "instagram", []), ["instagram"])).toBeNull(); // its problem says so
  });
  it("only Instagram refuses a PNG", () => {
    expect([pictureRefusal("instagram", "a.png") !== null, pictureRefusal("x", "a.png"), pictureRefusal("instagram", "a.jpg")]).toEqual([true, null, null]);
  });
});

describe("a channel's own text", () => {
  const kept = keepPictures(draft({ photos: jpg(1, 2) }), "x", jpg(1));
  it("Undo goes back to its own text, or to following the shared one, and keeps the picture choice", () => {
    const own = undoShortened(takeShortened(editOwn(kept, "x", "Mine."), "x", "M."), "x");
    expect([textFor(own, "x"), textFor({ ...own, text: "New." }, "x"), keysFor(own, "x")]).toEqual(["Mine.", "Mine.", jpg(1)]);
    const followed = undoShortened(takeShortened(kept, "x", "O."), "x");
    expect([textFor({ ...followed, text: "New." }, "x"), keysFor(followed, "x")]).toEqual(["New.", jpg(1)]);
  });
  it("Use the shared text keeps the picture choice, and there is nothing left to undo", () => {
    const d = followShared(takeShortened(kept, "x", "O."), "x");
    expect([textFor(d, "x"), keysFor(d, "x"), d.own.x?.before]).toEqual(["Oak.", jpg(1), undefined]);
  });
  it("typing and shortening keep the picture choice", () => {
    expect(keysFor(takeShortened(editOwn(kept, "x", "Mine."), "x", "M."), "x")).toEqual(jpg(1));
  });
});

describe("saveChannels", () => {
  const ids = newSaveIds();
  const ticks: PostTick[] = ["facebook", "threads", "x"];
  type Sent = { id: string | null; body: Record<string, unknown> };
  const run = async (answer: (s: Sent) => unknown, over: Partial<Parameters<typeof saveChannels>[0]> = {}) => {
    const sent: Sent[] = [];
    const post = vi.fn(async (id: string | null, body: object) => {
      const s = { id, body: body as Record<string, unknown> };
      sent.push(s);
      return (await answer(s)) as { id: string; repeated?: boolean };
    });
    const unsure: Unsure = over.unsure ?? {};
    return { ...(await saveChannels({ draft: draft(), ticks, saved: {}, ids, ...over, unsure, post })), unsure, sent, order: sent.map((s) => s.body.tick ?? s.body.channel) };
  };
  const name = (s: Sent) => String(s.body.tick ?? s.body.channel);
  const ok = (s: Sent) => ({ id: name(s), repeated: s.body.action ? false : undefined });
  const fail = (what: string, e: Error) => (s: Sent) => {
    if (name(s) === what) throw e;
    return ok(s);
  };
  const lost = new ApiError(0, "Can't reach the server");

  it("the chosen product goes with the first post only, and taking it off after a lost answer counts as a change", async () => {
    const r = await run(ok, { productId: "p1" });
    expect(r.sent.map((s) => s.body.productId)).toEqual(["p1", undefined, undefined]);
    const failed = await run(fail("FACEBOOK_POST", lost), { ticks: ["facebook"], productId: "p1" });
    expect((await run(ok, { ticks: ["facebook"], unsure: { ...failed.unsure } })).saved.facebook?.differs).toBe(true);
    expect((await run(ok, { ticks: ["facebook"], productId: "p1", unsure: { ...failed.unsure } })).saved.facebook?.differs).toBe(false);
  });

  it("the date, the group and the channel's own request id go with the first post only", async () => {
    const r = await run(ok, { scheduledFor: "2026-12-20T09:00:00.000Z" });
    expect(r.sent[0]).toEqual({ id: null, body: { channel: "FACEBOOK_POST", text: "Oak.", photoKeys: [], scheduledFor: "2026-12-20T09:00:00.000Z", requestId: ids.request.facebook, group: ids.group } });
    expect(r.sent.slice(1)).toEqual(["threads", "x"].map((tick) => ({ id: "FACEBOOK_POST", body: { action: "addChannel", tick, text: "Oak.", photoKeys: [] } })));
  });
  it("a lost answer stops it, and that channel goes first on the next try, under the same id", async () => {
    const a = await run(fail("threads", lost));
    expect([a.order, Object.keys(a.saved), Object.keys(a.failed), Object.keys(a.unsure)]).toEqual([["FACEBOOK_POST", "threads"], ["facebook"], ["threads"], ["threads"]]);
    const b = await run(fail("THREADS_POST", lost), { ticks: ["threads", "x"] });
    const c = await run(ok, { ticks: ["facebook", "threads", "x"], unsure: b.unsure });
    expect(c.order).toEqual(["THREADS_POST", "facebook", "x"]);
    expect(c.sent[0]!.body.requestId).toBe(ids.request.threads);
  });
  it("a refusal leaves the next channel its turn and isn't unsure; a 500 is", async () => {
    const no = await run(fail("threads", new ApiError(409, "No.")));
    expect([no.order.length, Object.keys(no.saved), no.failed, no.unsure]).toEqual([3, ["facebook", "x"], { threads: "No." }, {}]);
    const broken = await run(fail("threads", new ApiError(500, "Broken.")));
    expect([Object.keys(broken.saved), Object.keys(broken.unsure)]).toEqual([["facebook", "x"], ["threads"]]);
  });
  it("there already: the same text is simply saved; another text, or two different tries, may not be in it", async () => {
    const there = (s: Sent) => ({ id: name(s), repeated: true });
    const saved: Saved = { facebook: { id: "f", differs: false } };
    const one: PostTick[] = ["facebook", "threads"];
    const first = await run(fail("threads", lost), { ticks: one, saved });
    expect((await run(there, { ticks: one, saved, unsure: { ...first.unsure } })).saved.threads).toEqual({ id: "threads", differs: false });
    expect((await run(there, { ticks: one, saved, unsure: { ...first.unsure }, draft: draft({ text: "Beech." }) })).saved.threads!.differs).toBe(true);
    const second = await run(fail("threads", lost), { ticks: one, saved, unsure: { ...first.unsure }, draft: draft({ text: "Beech." }) });
    for (const text of ["Oak.", "Beech."]) expect((await run(there, { ticks: one, saved, unsure: { ...second.unsure }, draft: draft({ text }) })).saved.threads!.differs).toBe(true);
  });
  it("a first post sent again after no answer: the server's word on whether it was there counts", async () => {
    const unsure = (await run(fail("THREADS_POST", lost), { ticks: ["threads"] })).unsure;
    const again = (repeated?: boolean) => run(() => ({ id: "t", repeated }), { ticks: ["threads"], unsure: { ...unsure }, draft: draft({ text: "Beech." }) });
    expect((await again()).saved.threads!.differs).toBe(true);
    expect((await again(false)).saved.threads!.differs).toBe(false);
  });
  it("the channel was taken meanwhile: that post, and the others are added to it", async () => {
    const r = await run(fail("FACEBOOK_POST", new ApiError(409, "Taken.", "group.channelTaken", { id: "old" })));
    expect(r.saved.facebook).toEqual({ id: "old", differs: true });
    expect([r.sent[1]!.id, r.failed]).toEqual(["old", {}]);
  });
});

describe("closingNote: what is said when New post closes before all are saved", () => {
  const s = { id: "1", differs: false };
  it("never says a post wasn't saved when it may have been", () => {
    expect(closingNote(["facebook", "threads"], { facebook: s }, { threads: "" })!.title).toBe("Threads may have been saved. Saved on Facebook");
    expect(closingNote(["facebook", "threads"], {}, { facebook: "" })!.title).toBe("Facebook may have been saved. Not on Threads");
    expect(closingNote(["facebook", "threads", "x"], { facebook: s }, { threads: "" })!.detail).toBe("Check the calendar for Threads before you write it again. To add the rest, open the saved post and press Edit, then Add channel.");
  });
  it("says what was and wasn't saved, and nothing when nothing was sent", () => {
    expect(closingNote(["facebook", "threads"], { facebook: s }, {})!.title).toBe("Saved on Facebook, not on Threads");
    expect(closingNote(["facebook", "threads"], {}, {})).toBeNull();
  });
});
