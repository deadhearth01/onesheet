import type { Channel, Video } from "../shared/types";
import { errorText, logEvent } from "./env";

const VIDEO_ID = /^[\w-]{11}$/;
const CHANNEL_ID = /^UC[\w-]{22}$/;

export class YouTubeError extends Error {}

/** An entry from the channel feed, before its cover has been chosen. */
export type Upload = Omit<Video, "cover">;

export type ChannelInput = { id: string } | { path: string };

export function parseChannelInput(input: string): ChannelInput | null {
  const text = input.trim();
  if (CHANNEL_ID.test(text)) return { id: text };
  if (/^@[^\s/?#]+$/.test(text)) return { path: text };

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (!/^(www\.|m\.)?youtube\.com$/i.test(url.hostname)) return null;

  const [first = "", second = ""] = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (first === "channel" && CHANNEL_ID.test(second)) return { id: second };
  if (first.startsWith("@") && first.length > 1) return { path: first };
  if ((first === "c" || first === "user") && second) return { path: `${first}/${second}` };
  return null;
}

export function parseVideoUrl(input: string): { id: string; isShort: boolean } | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/i, "").toLowerCase();
  const [first = "", second = ""] = url.pathname.split("/").filter(Boolean);

  let id = "";
  if (host === "youtu.be") id = first;
  else if (host === "youtube.com" && first === "watch") id = url.searchParams.get("v") ?? "";
  else if (host === "youtube.com" && ["shorts", "live", "embed"].includes(first)) id = second;
  return VIDEO_ID.test(id) ? { id, isShort: first === "shorts" } : null;
}

export async function resolveChannel(input: string, monidKey?: string): Promise<Channel> {
  const parsed = parseChannelInput(input);
  if (!parsed) throw new YouTubeError("That isn't a YouTube channel link. Use one like youtube.com/@yourname.");
  const id = "id" in parsed ? parsed.id : await findChannelId(parsed.path);
  const feed = await readUploads(id, monidKey);
  return { id, title: feed.channelTitle || ("path" in parsed ? parsed.path : id) };
}

/** Handles such as @name don't work in the feed address, so read the permanent id from the channel page. */
async function findChannelId(path: string): Promise<string> {
  const address = `https://www.youtube.com/${path.split("/").map(encodeURIComponent).join("/")}`;
  const response = await fetch(address, {
    headers: { "accept-language": "en", "user-agent": "Mozilla/5.0", cookie: "SOCS=CAI" },
  });
  if (response.status === 404) throw new YouTubeError("YouTube has no channel at that link. Check the spelling.");
  if (!response.ok || !response.body) throw new YouTubeError(`YouTube answered with an error (${response.status}). Try again.`);

  // The page is over 2 MB and the id appears early, so stop reading once it turns up.
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let tail = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const text = tail + value;
      const match = /(?:channel_id=|"externalId":"|youtube\.com\/channel\/)(UC[\w-]{22})/.exec(text);
      if (match?.[1]) return match[1];
      tail = text.slice(-80);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  throw new YouTubeError("Couldn't find the channel behind that link. Paste the youtube.com/channel/UC… link instead.");
}

export interface ChannelFeed {
  channelTitle: string;
  uploads: Upload[];
}

/** Reads the newest uploads from YouTube's own feed, or from Monid when the feed is down. */
export async function readUploads(channelId: string, monidKey?: string): Promise<ChannelFeed> {
  try {
    return await readChannelFeed(channelId);
  } catch (error) {
    logEvent("feed_down", { error: errorText(error) });
    const uploads = await secondLook(channelId, monidKey);
    if (!uploads) throw error;
    return { channelTitle: "", uploads };
  }
}

/**
 * Asks Monid for the same list. YouTube's feed can load fine and still miss a new video for many minutes,
 * so this also runs when the feed works but the expected upload isn't in it.
 */
export async function secondLook(channelId: string, monidKey?: string): Promise<Upload[] | null> {
  if (!monidKey) return null;
  try {
    return (await readMonid(channelId, monidKey)).uploads;
  } catch (error) {
    logEvent("monid_failed", { error: errorText(error) });
    return null;
  }
}

interface MonidReply {
  output?: { videos?: { id: string; title?: string; text?: string; postedAt?: string }[] } | null;
  providerResponse?: { httpStatus: number };
}

/** Monid's free endpoint: 200 calls a day, newest 10 videos. It stops at the limit and never charges. */
async function readMonid(channelId: string, key: string): Promise<ChannelFeed> {
  const response = await fetch("https://api.monid.ai/v1/run", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ provider: "sft", endpoint: "/free/youtube/channel-videos", input: { channel: channelId } }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw new YouTubeError(`Monid answered with status ${response.status}`);
  const { output, providerResponse } = await response.json<MonidReply>();
  if (!output?.videos) throw new YouTubeError(`Monid sent no videos (${providerResponse?.httpStatus ?? "no status"})`);
  return {
    channelTitle: "",
    uploads: output.videos
      .filter(({ id }) => VIDEO_ID.test(id))
      .map(({ id, title = "", text = "", postedAt }) => ({
        id,
        title,
        description: text,
        publishedAt: postedAt ?? new Date().toISOString(),
        isShort: false,
      })),
  };
}

/** YouTube's public feed lists the newest 15 public uploads. It fails now and then, so try three times. */
export async function readChannelFeed(channelId: string): Promise<ChannelFeed> {
  let problem = "";
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, attempt * 700));
    try {
      // The extra parameter skips YouTube's 15 minute cache.
      const response = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}&_=${Date.now()}`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) return parseFeed(await response.text());
      await response.body?.cancel();
      problem = `status ${response.status}`;
    } catch (error) {
      problem = errorText(error);
    }
  }
  throw new YouTubeError(`YouTube's upload list didn't load (${problem}).`);
}

export function parseFeed(xml: string): ChannelFeed {
  const head = xml.split("<entry>", 1)[0] ?? "";
  const uploads: Upload[] = [];
  for (const [, entry = ""] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const id = tagText(entry, "yt:videoId");
    if (!VIDEO_ID.test(id)) continue;
    uploads.push({
      id,
      title: tagText(entry, "title"),
      description: tagText(entry, "media:description"),
      publishedAt: tagText(entry, "published"),
      isShort: entry.includes(`youtube.com/shorts/${id}`),
    });
  }
  return { channelTitle: tagText(head, "title"), uploads };
}

function tagText(xml: string, tag: string): string {
  const match = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(xml);
  return decodeEntities(match?.[1] ?? "").trim();
}

function decodeEntities(text: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  return text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex, decimal, name) => {
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    if (decimal) return String.fromCodePoint(Number(decimal));
    return named[name] ?? whole;
  });
}

/** Looks up one public video by link. Used when someone pastes the link instead of waiting. */
export async function lookupVideo(input: string): Promise<Video> {
  const parsed = parseVideoUrl(input);
  if (!parsed) throw new YouTubeError("That isn't a YouTube video link. Copy it from the video's Share button.");
  const watchUrl = encodeURIComponent(`https://www.youtube.com/watch?v=${parsed.id}`);
  const response = await fetch(`https://www.youtube.com/oembed?format=json&url=${watchUrl}`);
  if (response.status === 401 || response.status === 403) {
    throw new YouTubeError("That video is private or can't be embedded. Change it in YouTube Studio, then try again.");
  }
  if (!response.ok) throw new YouTubeError("YouTube can't find that video. Check that it has finished processing.");
  const { title } = await response.json<{ title: string }>();
  return { ...parsed, title, publishedAt: new Date().toISOString(), cover: await pickCover(parsed.id) };
}

/** The sharpest thumbnail only exists for HD uploads, so check before using it. */
export async function pickCover(videoId: string): Promise<string> {
  const best = `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;
  const response = await fetch(best, { method: "HEAD" }).catch(() => null);
  return response?.ok ? best : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

const PAGE_HEADERS = { "accept-language": "en", "user-agent": "Mozilla/5.0", cookie: "SOCS=CAI" };

/** Feeds a page to `read` piece by piece until it returns true. YouTube's pages are over 1 MB, so stopping early matters. */
async function scanPage(address: string, read: (piece: string) => boolean): Promise<void> {
  const response = await fetch(address, { headers: PAGE_HEADERS, signal: AbortSignal.timeout(8_000) });
  if (!response.ok || !response.body) throw new YouTubeError(`YouTube's page didn't load (${response.status}).`);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done || read(value)) return;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

/** Collects video ids from thumbnails as a page streams in. Returns true once it has enough. */
export function videoIdCollector(ids: Set<string>, enough = 3): (piece: string) => boolean {
  let tail = "";
  return (piece) => {
    const text = tail + piece;
    tail = text.slice(-40);
    if (text.includes("/vi/")) for (const [, id = ""] of text.matchAll(/\/vi\/([\w-]{11})\//g)) ids.add(id);
    return ids.size >= enough;
  };
}

/** The newest videos on the channel's own page. New uploads show up here well before they reach the feed. */
export async function newestOnPage(channelId: string, tab: "videos" | "shorts"): Promise<string[]> {
  const ids = new Set<string>();
  await scanPage(`https://www.youtube.com/channel/${channelId}/${tab}`, videoIdCollector(ids));
  return [...ids];
}

type Details = Pick<Upload, "title" | "publishedAt"> & { description: string; channelId: string };

/** Picks title, owner, description and publish time out of a video's page as it streams in. */
export function detailsCollector(done: (details: Details) => void): (piece: string) => boolean {
  const marker = '"shortDescription":"';
  let text = "";
  return (piece) => {
    text += piece;
    // The title comes just before the description, and the date a little after. Nothing earlier is needed.
    if (!text.includes(marker)) {
      text = text.slice(-8_000);
      return false;
    }
    const value = (pattern: RegExp) => {
      const match = pattern.exec(text)?.[1];
      return match === undefined ? null : (JSON.parse(`"${match}"`) as string);
    };
    const title = value(/"title":"((?:[^"\\]|\\.)*)","lengthSeconds"/);
    const description = value(/"shortDescription":"((?:[^"\\]|\\.)*)"/);
    const publishedAt = value(/"publishDate":"([^"]+)"/);
    // The owner sits between this video's own length and description. Other channel ids on the page don't count.
    const channelId = value(/"lengthSeconds":"\d+",(?:(?!"shortDescription")[\s\S])*?"channelId":"(UC[\w-]{22})"/);
    if (title === null || description === null || publishedAt === null || channelId === null) return text.length > 400_000;
    done({ title, description, publishedAt, channelId });
    return true;
  };
}

/** One video and the channel that owns it, from its own page. Null when YouTube doesn't show us all of it. */
export async function readVideo(id: string, isShort: boolean): Promise<(Upload & { channelId: string }) | null> {
  let upload: (Upload & { channelId: string }) | null = null;
  await scanPage(
    `https://www.youtube.com/watch?v=${id}`,
    detailsCollector((details) => {
      upload = { id, isShort, ...details };
    }),
  );
  return upload;
}
