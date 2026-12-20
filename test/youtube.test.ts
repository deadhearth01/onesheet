import { afterEach, describe, expect, it, vi } from "vitest";
import { detailsCollector, parseChannelInput, parseFeed, parseVideoUrl, readUploads, secondLook, videoIdCollector } from "../src/worker/youtube";

const ID = "UCSMOQeBJ2RAnuFungnQOxLg";

describe("parseChannelInput", () => {
  it.each([
    [ID, { id: ID }],
    [`https://www.youtube.com/channel/${ID}`, { id: ID }],
    ["@moon.devs", { path: "@moon.devs" }],
    ["youtube.com/@moondevs/videos", { path: "@moondevs" }],
    ["https://m.youtube.com/c/Blender", { path: "c/Blender" }],
    ["https://evil.com/@moondevs", null],
    ["hello", null],
  ])("%s", (input, expected) => expect(parseChannelInput(input)).toEqual(expected));
});

describe("parseVideoUrl", () => {
  it.each([
    ["https://youtu.be/WhWc3b3KhnY?si=abc", { id: "WhWc3b3KhnY", isShort: false }],
    ["https://www.youtube.com/watch?v=WhWc3b3KhnY&t=3", { id: "WhWc3b3KhnY", isShort: false }],
    ["youtube.com/shorts/WhWc3b3KhnY", { id: "WhWc3b3KhnY", isShort: true }],
    ["https://youtube.com.evil.com/watch?v=WhWc3b3KhnY", null],
    ["https://youtu.be/short", null],
  ])("%s", (input, expected) => expect(parseVideoUrl(input)).toEqual(expected));
});

describe("parseFeed", () => {
  it("reads uploads, decodes text and spots Shorts", () => {
    const feed = parseFeed(`<feed><title>Moon &amp; Co</title>
      <entry><yt:videoId>WhWc3b3KhnY</yt:videoId><title>Rain &quot;live&quot; &#39;26</title>
        <link rel="alternate" href="https://www.youtube.com/shorts/WhWc3b3KhnY"/>
        <published>2026-12-20T15:00:00+00:00</published>
        <media:group><media:title>x</media:title><media:description>One
https://x.dev/r/a-b</media:description></media:group></entry>
      <entry><yt:videoId>eRsGyueVLvQ</yt:videoId><title>No description</title><published>2026-12-19T15:00:00+00:00</published><media:description/></entry></feed>`);
    expect(feed.channelTitle).toBe("Moon & Co");
    expect(feed.uploads).toEqual([
      { id: "WhWc3b3KhnY", title: `Rain "live" '26`, description: "One\nhttps://x.dev/r/a-b", publishedAt: "2026-12-20T15:00:00+00:00", isShort: true },
      { id: "eRsGyueVLvQ", title: "No description", description: "", publishedAt: "2026-12-19T15:00:00+00:00", isShort: false },
    ]);
  });
});

describe("readUploads", () => {
  afterEach(() => vi.unstubAllGlobals());

  const feedDown = () => new Response("gone", { status: 404 });
  const monidUp = () =>
    Response.json({
      output: { videos: [{ id: "WhWc3b3KhnY", title: "Rain", text: "https://x.dev/r/rain-a2b3", postedAt: "2026-12-20T15:00:00Z" }] },
    });
  const answer = (monid: () => Response) =>
    vi.fn(async (url: string) => (url.startsWith("https://api.monid.ai/") ? monid() : feedDown()));

  it("tries the feed three times, then uses Monid", async () => {
    const fetcher = answer(monidUp);
    vi.stubGlobal("fetch", fetcher);
    const { uploads } = await readUploads(ID, "key");
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(uploads[0]).toMatchObject({ id: "WhWc3b3KhnY", description: "https://x.dev/r/rain-a2b3" });
  });

  it("reports the feed's problem when there is no backup, or the backup fails too", async () => {
    vi.stubGlobal("fetch", answer(() => new Response("limit", { status: 429 })));
    await expect(readUploads(ID)).rejects.toThrow("status 404");
    await expect(readUploads(ID, "key")).rejects.toThrow("status 404");
  });

  it("takes a second look without touching the feed, and shrugs off its failures", async () => {
    const fetcher = answer(monidUp);
    vi.stubGlobal("fetch", fetcher);
    expect((await secondLook(ID, "key"))?.[0]?.title).toBe("Rain");
    expect(fetcher).toHaveBeenCalledTimes(1);
    vi.stubGlobal("fetch", answer(() => new Response("limit", { status: 429 })));
    expect(await secondLook(ID, "key")).toBeNull();
    expect(await secondLook(ID)).toBeNull();
  });
});

describe("reading YouTube's pages piece by piece", () => {
  const pieces = (text: string, size: number) => text.match(new RegExp(`[\\s\\S]{1,${size}}`, "g")) ?? [];

  it("finds the only video of a small channel, even when its id is cut in half", () => {
    for (const size of [5, 17, 400]) {
      const ids = new Set<string>();
      const read = videoIdCollector(ids);
      for (const piece of pieces(`${"x".repeat(300)}https://i.ytimg.com/vi/E2emaKpeJ8g/hq720.jpg ${"y".repeat(300)}`, size)) read(piece);
      expect([...ids]).toEqual(["E2emaKpeJ8g"]);
    }
  });

  it("reads title, description and date, with quotes, line breaks and Telugu", () => {
    const page = `${"z".repeat(20_000)}"videoDetails":{"title":"Say \\"వాన\\"","lengthSeconds":"17","keywords":["a"],"channelId":"UCSMOQeBJ2RAnuFungnQOxLg","shortDescription":"One\\n\\nhttps://x.dev/r/a-b2c3","x":1}${"w".repeat(9_000)}"publishDate":"2026-12-20T07:34:36-08:00"`;
    for (const size of [7, 1000, 50_000]) {
      const found: unknown[] = [];
      const read = detailsCollector((details) => found.push(details));
      pieces(page, size).some(read);
      expect(found).toEqual([{ title: 'Say "వాన"', description: "One\n\nhttps://x.dev/r/a-b2c3", publishedAt: "2026-12-20T07:34:36-08:00", channelId: ID }]);
    }
  });

  it("gives nothing when the owner isn't clear, even if other channels are named on the page", () => {
    const page = `"channelId":"${ID}" "title":"T","lengthSeconds":"17","shortDescription":"D","channelId":"${ID}" "publishDate":"2026-12-20T07:34:36-08:00"`;
    const found: unknown[] = [];
    detailsCollector((details) => found.push(details))(page);
    expect(found).toEqual([]);
  });
});
