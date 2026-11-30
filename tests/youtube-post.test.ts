import { describe, expect, it } from "vitest";
import { emptyYouTubeDraft, tagList, youtubeBody, youtubeDraftProblem, type YouTubeDraft } from "@/components/workspace/youtube-post-fields";

const video = { kind: "reel" as const, id: "r1", title: "Oak", previewUrl: "https://signed/x.mp4", short: true };
const ready: YouTubeDraft = { video, title: "Oak table care", description: "Three steps.", privacy: "unlisted", madeForKids: false, tags: " oak, table care ,," };

describe("New post for YouTube", () => {
  it("asks for the video first, then YouTube's own checks", () => {
    expect(youtubeDraftProblem(emptyYouTubeDraft())).toMatch(/Choose the video/);
    expect(youtubeDraftProblem({ ...ready, madeForKids: null })).toMatch(/made for kids/);
    expect(youtubeDraftProblem({ ...ready, title: "a > b" })).toMatch(/< or >/);
    expect(youtubeDraftProblem(ready)).toBeNull();
  });
  it("sends the server's YouTubePostInput, tags split on commas", () => {
    expect(tagList(ready.tags)).toEqual(["oak", "table care"]);
    expect(youtubeBody(ready)).toEqual({
      channel: "YOUTUBE_VIDEO", title: "Oak table care", description: "Three steps.", privacy: "unlisted", madeForKids: false, tags: ["oak", "table care"], source: { kind: "reel", id: "r1" },
    });
  });
});

describe("the YouTube upload's limits as shown", () => {
  it("says 2 GB and 60 minutes, from the shared limits", async () => {
    const { UPLOAD_LIMITS_TEXT } = await import("@/components/workspace/youtube-post-fields");
    expect(UPLOAD_LIMITS_TEXT).toBe("MP4 or MOV, up to 2 GB and 60 minutes");
  });
});
