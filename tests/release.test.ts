import { describe, expect, it } from "vitest";
import { addedTooMany, addPhotosEdit, draftPictureCount, nonJpeg, boardChoice, defaultAccount, plannedAccount, mergeBoards, photoShortfall, publishBlocker, publishCalls, usablePhotos, videoEdit, type PublishCheck } from "@/components/workspace/release";

describe("publishCalls", () => {
  const body = { connectionId: "c1" };
  it("approves without booking a post, then publishes, only when awaiting approval", () => {
    expect(publishCalls(4, "AWAITING_APPROVAL", body, undefined, null)).toEqual([
      { action: "decide", version: 4, verdict: "APPROVED", noAutoPublish: true, seenScheduledFor: null },
      { action: "publish", version: 4, connectionId: "c1" },
    ]);
  });
  it("the approval sends the planned date shown (the server's token: refused without it)", () => {
    expect(publishCalls(4, "AWAITING_APPROVAL", body, undefined, "2026-12-20T09:00:00.000Z")[0]).toMatchObject({ action: "decide", seenScheduledFor: "2026-12-20T09:00:00.000Z" });
  });
  it("only publishes once approved", () => {
    expect(publishCalls(4, "APPROVED", body, undefined, null)).toEqual([{ action: "publish", version: 4, connectionId: "c1" }]);
  });
});

describe("boardChoice", () => {
  const boards = [{ id: "b1" }, { id: "b2" }, { id: "b3" }];
  it("starts on the planned board when the account lists it, on none when it doesn't, on the first with none planned", () => {
    expect(boardChoice(boards, "", "b2", null)).toBe("b2");
    expect(boardChoice(boards, "", "gone", null)).toBeNull();
    expect(boardChoice(boards, "", null, null)).toBe("b1");
  });
  it("keeps the person's pick once the plan was applied", () => {
    expect(boardChoice(boards, "b3", "b2", "b2")).toBeNull();
  });
  it("moves to a plan set or changed while the form is open", () => {
    expect(boardChoice(boards, "b1", "b3", "b2")).toBe("b3");
    expect(boardChoice(boards, "b1", "b3", null)).toBe("b3");
  });
  it("on another account, clears a board that isn't listed there, and never starts on one nobody planned", () => {
    expect(boardChoice([{ id: "x1" }], "b2", "b2", "b2")).toBe("");
    expect(boardChoice([{ id: "x1" }], "x1", "b2", "b2")).toBeNull();
    expect(boardChoice([], "b2", "b2", null)).toBeNull();
  });
});

describe("publishBlocker", () => {
  const ok: PublishCheck = { needsBoard: true, boards: [{}], boardId: "b1", uploading: false, imageCount: 1, minImages: 1, maxImages: 1, allHttps: true, later: false, runAt: "", now: new Date("2026-11-30T12:00:00") };
  it("is null when everything is in place", () => expect(publishBlocker(ok)).toBeNull());
  it.each<[Partial<PublishCheck>, string]>([
    [{ boardId: "", boards: undefined }, "Loading boards from Pinterest…"],
    [{ boardId: "", boards: null }, "Boards couldn't be loaded from Pinterest."],
    [{ boardId: "", boards: [] }, "This account has no boards yet: create one below."],
    [{ boardId: "" }, "Choose a board."],
    [{ uploading: true }, "Wait for the upload to finish."],
    [{ imageCount: 0 }, "Add an image."],
    [{ imageCount: 1, minImages: 2, maxImages: 10 }, "Add at least 2 images."],
    [{ imageCount: 2 }, "Use at most 1 image."],
    [{ imageCount: 1, minImages: 0, maxImages: 0 }, "Reels take a video, not images."],
    [{ allHttps: false }, "Image links must start with https://."],
    [{ noVideo: true }, "This reel has no video yet. Choose one above: it makes a new draft that needs approval before it can publish."],
    [{ later: true }, "Pick a date and time."],
    [{ later: true, runAt: "2026-11-30T11:59" }, "Pick a time in the future."],
  ])("%j says %s", (change, reason) => expect(publishBlocker({ ...ok, ...change })).toBe(reason));
  it("a board isn't asked for when the channel has none", () => expect(publishBlocker({ ...ok, needsBoard: false, boardId: "" })).toBeNull());
  it("a future time passes", () => expect(publishBlocker({ ...ok, later: true, runAt: "2026-11-30T12:30" })).toBeNull());
});

describe("mergeBoards", () => {
  const oak = { id: "b1", name: "Oak" }, pine = { id: "b2", name: "Pine" };
  it("keeps the served state when nothing was made here", () => {
    expect(mergeBoards(undefined, [])).toBeUndefined();
    expect(mergeBoards(null, [])).toBeNull();
    expect(mergeBoards([oak], [])).toEqual([oak]);
  });
  it("adds boards made here once, after the served ones", () => expect(mergeBoards([oak], [oak, pine])).toEqual([oak, pine]));
  it("shows a board made here while the list couldn't load or is still loading", () => {
    expect(mergeBoards(null, [pine])).toEqual([pine]);
    expect(mergeBoards(undefined, [pine])).toEqual([pine]);
  });
});

describe("defaultAccount", () => {
  const accounts = [{ id: "a1" }, { id: "a2" }];
  it("starts on the account the post was planned for when it is listed", () => {
    expect(defaultAccount(accounts, "a2")).toBe("a2");
  });
  it("else the first account, as before (none planned, or the planned one not active)", () => {
    expect(defaultAccount(accounts, null)).toBe("a1");
    expect(defaultAccount(accounts, undefined)).toBe("a1");
    expect(defaultAccount(accounts, "gone")).toBe("a1");
    expect(defaultAccount([], "a2")).toBe("");
  });
  it("none for a LinkedIn post whose Page is broken or gone, or that names none of several; the only one when it names none", () => {
    expect(defaultAccount(accounts, "gone", undefined, "LINKEDIN")).toBe("");
    expect(defaultAccount(accounts, "a2", undefined, "LINKEDIN")).toBe("a2");
    expect(defaultAccount(accounts, null, undefined, "LINKEDIN")).toBe("");
    expect(defaultAccount(accounts.slice(0, 1), null, undefined, "LINKEDIN")).toBe("a1");
    expect(defaultAccount(accounts, null, undefined, "META")).toBe("a1");
    expect(defaultAccount(accounts, "gone", undefined, "META")).toBe("a1");
  });
  it("none for one of several accounts' copies whose own account can't take it: the others have theirs", () => {
    expect(defaultAccount(accounts, "gone", { account: "Page C", draftOnly: false, ready: false })).toBe("");
    expect(defaultAccount(accounts, null, { account: null, draftOnly: true, ready: false })).toBe("");
    expect(defaultAccount(accounts, "a2", { account: "Page B", draftOnly: false, ready: true })).toBe("a2");
  });
});

describe("plannedAccount", () => {
  const accounts = [{ id: "a1" }, { id: "a2" }];
  const boards = { a1: [{ id: "tables" }], a2: [{ id: "outdoor" }] };
  it("is the account that lists the pin's planned board, not the first", () => {
    expect(plannedAccount(accounts, null, "outdoor", boards)).toBe("a2");
    expect(plannedAccount(accounts, "a1", "outdoor", boards)).toBe("a2");
  });
  it("is the pin's own account when several share the board", () => {
    const shared = { a1: [{ id: "both" }], a2: [{ id: "both" }] };
    expect(plannedAccount(accounts, "a2", "both", shared)).toBe("a2");
    expect(plannedAccount(accounts, null, "both", shared)).toBe("a1");
  });
  it("is nobody's when its own account is gone and no other lists the board", () => {
    expect(plannedAccount(accounts, "broken", "gone", boards)).toBe("");
  });
  it("is nobody's when no account lists the board, so the person chooses", () => {
    expect(plannedAccount(accounts, null, "gone", boards)).toBe("");
    expect(plannedAccount(accounts, null, "outdoor", { ...boards, a2: null })).toBe("");
  });
  it("leaves posts without a board, a single account and a copy made for one account as they were", () => {
    expect(plannedAccount(accounts, null, null, boards)).toBeNull();
    expect(plannedAccount(accounts.slice(0, 1), null, "gone", boards)).toBeNull();
    expect(plannedAccount(accounts, "a1", "outdoor", boards, { account: "A", draftOnly: false, ready: true })).toBe("a1");
  });
});

describe("adding pictures a fixed draft lacks", () => {
  const carousel = { minImages: 2, maxImages: 10 };
  it("counts the pictures a carousel draft is short of", () => {
    expect(photoShortfall({ ...carousel, photoCount: 1 })).toBe(1);
    expect(photoShortfall({ ...carousel, photoCount: 0 })).toBe(2);
    expect(photoShortfall({ ...carousel, photoCount: 2 })).toBe(0);
  });
  it("offers nothing when the channel takes no pictures or needs none", () => {
    expect(photoShortfall({ photoCount: 0, minImages: 0, maxImages: 0 })).toBe(0);
    expect(photoShortfall({ photoCount: 0, minImages: 0, maxImages: 1 })).toBe(0);
  });
  it("sends the editor's edit of the same version with the pictures added, each once", () => {
    const body = { hook: "h", caption: "c", hashtags: ["#a"], slides: ["s"], script: [], pinTitle: "", altText: "alt", photoKeys: ["w/b/1.jpg"], needsConfirmation: ["x"], youtube: {} };
    expect(addPhotosEdit(3, body, ["w/b/2.jpg", "w/b/1.jpg"])).toEqual({
      action: "edit", version: 3,
      body: { hook: "h", caption: "c", hashtags: ["#a"], slides: ["s"], script: [], pinTitle: "", altText: "alt", photoKeys: ["w/b/1.jpg", "w/b/2.jpg"] },
    });
  });
  it("puts a clip on a reel's draft as the same edit, its text kept and its pictures left to the server", () => {
    const body = { hook: "h", caption: "c", hashtags: ["#a"], slides: [], script: ["one"], pinTitle: "", altText: "", photoKeys: ["w/b/cover.jpg"] };
    expect(videoEdit(3, body, "w/b/clip.mp4")).toEqual({
      action: "edit", version: 3,
      body: { hook: "h", caption: "c", hashtags: ["#a"], slides: [], script: ["one"], pinTitle: "", altText: "", videoKey: "w/b/clip.mp4" },
    });
  });
  it("takes the pictures Instagram can't post off a draft the pictures are added to", () => {
    const body = { hook: "h", caption: "c", hashtags: [], slides: [], script: [], pinTitle: "", altText: "", photoKeys: ["w/b/1.png", "w/b/2.png"] };
    expect(addPhotosEdit(3, body, ["w/b/3.jpg", "w/b/4.jpg"], "INSTAGRAM").body.photoKeys).toEqual(["w/b/3.jpg", "w/b/4.jpg"]);
    expect(addPhotosEdit(3, { ...body, photoKeys: ["w/b/1.png", "w/b/0.jpg"] }, ["w/b/3.jpg"], "INSTAGRAM").body.photoKeys).toEqual(["w/b/0.jpg", "w/b/3.jpg"]);
    expect(addPhotosEdit(3, body, ["w/b/3.jpg"], "PINTEREST").body.photoKeys).toEqual(["w/b/1.png", "w/b/2.png", "w/b/3.jpg"]);
  });
  it("counts only JPEG pictures for Instagram", () => {
    const photos = [{ key: "a.jpg" }, { key: "b.png" }, { key: "c.JPEG" }];
    expect(usablePhotos("INSTAGRAM", photos).map((p) => p.key)).toEqual(["a.jpg", "c.JPEG"]);
    expect(usablePhotos("PINTEREST", photos)).toHaveLength(3);
  });
  it("blocks Publish while added pictures wait to be saved as a new draft", () => {
    const ok: PublishCheck = { needsBoard: false, boards: [], boardId: "", uploading: false, imageCount: 2, minImages: 2, maxImages: 10, allHttps: true, later: false, runAt: "", now: new Date() };
    expect(publishBlocker({ ...ok, photosAdded: true })).toBe("Save the added pictures first. The new draft needs approval before it can publish.");
    expect(publishBlocker({ ...ok, photosAdded: false })).toBeNull();
  });
});

describe("the add-pictures limits", () => {
  it("says how many more a short carousel needs instead of a bare image count", () => {
    const ok: PublishCheck = { needsBoard: false, boards: [], boardId: "", uploading: false, imageCount: 1, minImages: 2, maxImages: 10, allHttps: true, later: false, runAt: "", now: new Date() };
    expect(publishBlocker({ ...ok, shortBy: 1 })).toBe("This carousel needs 1 more picture. Add them above as a new draft.");
    expect(publishBlocker({ ...ok, shortBy: 2, imageCount: 0 })).toBe("This carousel needs 2 more pictures. Add them above as a new draft.");
    expect(publishBlocker({ ...ok, shortBy: 1, minImages: 1, maxImages: 1, imageCount: 0 })).toBe("This post needs a picture. Add it above as a new draft.");
  });
  it("counts the draft's keys, not its signed previews", () => {
    expect(draftPictureCount("INSTAGRAM", ["a.jpg", "b.png"])).toEqual({ all: 2, usable: 1 });
    expect(draftPictureCount("PINTEREST", ["a.jpg", "b.png"])).toEqual({ all: 2, usable: 2 });
  });
  it("refuses more added pictures than fit with the draft's own", () => {
    expect(addedTooMany(10, 9, 1)).toBeNull();
    expect(addedTooMany(10, 9, 3)).toBe("This channel takes at most 10 pictures and the draft has 9: remove 2.");
  });
  it("refuses non-JPEG files for Instagram only", () => {
    expect(nonJpeg("INSTAGRAM", [{ type: "image/jpeg" }, { type: "image/png" }])).toBe(true);
    expect(nonJpeg("INSTAGRAM", [{ type: "image/jpeg" }])).toBe(false);
    expect(nonJpeg("PINTEREST", [{ type: "image/png" }])).toBe(false);
  });
});

describe("altTextEdit", () => {
  it("sends every text field with the new alt text, and no pictures (the server keeps them)", async () => {
    const { altTextEdit } = await import("@/components/workspace/release");
    const body = { hook: "h", caption: "c", hashtags: ["#a"], slides: ["s"], script: [], pinTitle: "", altText: "old", photoKeys: ["k1"] };
    expect(altTextEdit(3, body, "new")).toEqual({ action: "edit", version: 3, body: { hook: "h", caption: "c", hashtags: ["#a"], slides: ["s"], script: [], pinTitle: "", altText: "new" } });
    expect(altTextEdit(3, body, "").body.altText).toBe("");
  });
});
