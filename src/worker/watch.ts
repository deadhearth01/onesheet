import { hashtagsIn, pageDescription } from "../shared/text";
import type { Release, Video } from "../shared/types";
import { type Bindings, errorText, logEvent, siteUrl } from "./env";
import { findMatch } from "./match";
import * as store from "./store";
import { postRelease, TelegramError } from "./telegram";
import { DEFAULT_THEMES, themeFromCover } from "./theme";
import { newestOnPage, pickCover, readChannelFeed, readVideo, secondLook, type Upload } from "./youtube";

/** Everything the two minute timer does. Each part can fail without stopping the others. */
export async function runTimer(env: Bindings): Promise<void> {
  await attempt("check_channel", () => checkChannel(env));
  await attempt("wake_watcher", () => wakeWatcher(env));
  await attempt("send_posts", () => sendQueuedPosts(env));
  await attempt("paint_page", () => paintNextPage(env));
}

/** Starts the every-few-seconds look, if it isn't running already. */
export async function wakeWatcher(env: Bindings): Promise<void> {
  if ((await store.listWaiting(env.DB)).length > 0) await env.WATCHER.getByName("studio").wake();
}

async function attempt(step: string, work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (error) {
    logEvent("timer_step_failed", { step, error: errorText(error) });
  }
}

const MINUTE = 60_000;

/**
 * Monid allows 200 free calls a day, so ask often only while the upload is likely:
 * every 45 seconds for 15 minutes after a release is made, every 4 minutes in the first hour, then every 10.
 */
export function isSecondLookDue(lastLook: string | null | undefined, newestRelease: string, now = Date.now()): boolean {
  if (!lastLook) return true;
  const age = now - Date.parse(newestRelease);
  const pause = age < 15 * MINUTE ? 0.75 * MINUTE : age < 60 * MINUTE ? 4 * MINUTE : 10 * MINUTE;
  return now - Date.parse(lastLook) >= pause;
}

/** Reads the channel's newest uploads and publishes the page of any release they belong to. */
export async function checkChannel(env: Bindings, { askedByPerson = false } = {}): Promise<void> {
  const [{ channel }, waiting, report] = await Promise.all([
    store.readSettings(env.DB),
    store.listWaiting(env.DB),
    store.readWatchReport(env.DB),
  ]);
  const newest = waiting.at(-1)?.release.createdAt;
  if (!channel || !newest) return;

  let uploads: Upload[] = [];
  let problem: string | null = null;
  let secondLookAt = report?.secondLookAt ?? null;
  try {
    ({ uploads } = await readChannelFeed(channel.id));
  } catch (error) {
    problem = errorText(error);
    logEvent("channel_check_failed", { error: problem });
  }

  const isMissing = waiting.some(({ release }) => findMatch(release, uploads)?.by !== "link");
  // The watcher asks Monid on its own schedule. The timer only steps in when that has gone quiet.
  const watcherIsQuiet = Date.now() - Date.parse(secondLookAt ?? "1970-01-01") > 15 * MINUTE;
  if (isMissing && (askedByPerson || watcherIsQuiet)) {
    const more = await monidUploads(env, channel.id);
    const known = new Set(uploads.map(({ id }) => id));
    // Monid answering means the check worked, even if YouTube's feed didn't.
    if (more) problem = null;
    const extra = (more ?? []).filter(({ id }) => !known.has(id));
    if (extra.length > 0) logEvent("feed_is_behind", { missing: extra.length });
    uploads = [...extra, ...uploads];
    secondLookAt = new Date().toISOString();
  }
  await store.saveWatchReport(env.DB, { checkedAt: new Date().toISOString(), error: problem, secondLookAt });
  if (problem) return;

  await settle(env, waiting, uploads);
}

type Waiting = Awaited<ReturnType<typeof store.listWaiting>>;

/** Publishes or suggests a match for every waiting release. */
async function settle(env: Bindings, waiting: Waiting, uploads: Upload[]): Promise<void> {
  const taken = new Set(await store.listUsedVideoIds(env.DB));
  for (const { release, rejected } of waiting) {
    const match = findMatch(release, uploads, new Set([...taken, ...rejected]));
    if (!match) continue;
    if (match.by === "title" && release.candidate?.id === match.upload.id) continue;

    const video: Video = { ...match.upload, cover: await pickCover(match.upload.id) };
    logEvent("upload_found", { slug: release.slug, video: video.id, by: match.by });
    if (match.by === "link") {
      taken.add(video.id);
      await goLive(env, release, video);
    } else {
      await store.setCandidate(env.DB, release.slug, video);
    }
  }
}

/** What the quick look remembers between rounds. */
export interface Glance {
  round: number;
  /** Videos already read, so each one costs a single extra request. */
  readIds: string[];
  askedMonidAt: string | null;
}
export const FIRST_GLANCE: Glance = { round: 0, readIds: [], askedMonidAt: null };

/** How long until the next quick look: 5 seconds while an upload is likely, slower when a release waits for hours. */
export function nextLookIn(newestRelease: string, now = Date.now()): number {
  return now - Date.parse(newestRelease) < 3 * 60 * MINUTE ? 5_000 : 30_000;
}

/** Every call to Monid goes through here, so no path can run past its free limit. */
async function monidUploads(env: Bindings, channelId: string): Promise<Upload[] | null> {
  if (!env.MONID_API_KEY) return null;
  if (!(await store.takeMonidCall(env.DB))) {
    logEvent("monid_allowance_used");
    return null;
  }
  return secondLook(channelId, env.MONID_API_KEY);
}

export interface Look {
  memory: Glance;
  /** Milliseconds until the next look, or null when nothing is waiting. */
  wait: number | null;
  isMonidDue: boolean;
}

/**
 * The quick look: one request for the channel page, and only when a new video is on it, one more to read it.
 * YouTube turns away about half of these requests from shared servers, so Monid is asked as well, on a slower beat.
 */
export async function glance(env: Bindings, memory: Glance): Promise<Look> {
  const [{ channel }, waiting] = await Promise.all([store.readSettings(env.DB), store.listWaiting(env.DB)]);
  const newest = waiting.at(-1)?.release.createdAt;
  if (!channel || !newest) return { memory, wait: null, isMonidDue: false };
  const next: Glance = { ...memory, round: memory.round + 1 };

  // Shorts live on a tab of their own. They get every third look.
  const tab = next.round % 3 === 0 ? "shorts" : "videos";
  const onPage = await newestOnPage(channel.id, tab).catch(() => []);
  const fresh = onPage.filter((id) => !memory.readIds.includes(id)).slice(0, 3);
  const read = await Promise.all(fresh.map((id) => readVideo(id, tab === "shorts").catch(() => null)));
  const readable = read.filter((upload) => upload !== null);
  // A channel page can show other people's videos too. Only the channel's own may open a release page.
  const uploads = readable.filter(({ channelId }) => channelId === channel.id).map(({ channelId: _, ...upload }) => upload);
  await store.touchWatchReport(env.DB, false);
  if (fresh.length > 0) logEvent("new_on_page", { fresh, read: readable.length, own: uploads.map(({ id }) => id) });
  if (uploads.length > 0) await settle(env, waiting, uploads);
  next.readIds = [...readable.map(({ id }) => id), ...memory.readIds].slice(0, 100);

  const isUnread = readable.length < fresh.length;
  const sinceMonid = Date.now() - Date.parse(memory.askedMonidAt ?? "1970-01-01");
  const isMonidDue = isSecondLookDue(memory.askedMonidAt, newest) || (isUnread && sinceMonid > 20_000);
  if (isMonidDue) next.askedMonidAt = new Date().toISOString();
  return { memory: next, wait: nextLookIn(newest), isMonidDue };
}

/** Asks Monid and checks everything it lists, so a description that was corrected after uploading counts too. */
export async function askMonid(env: Bindings): Promise<void> {
  const { channel } = await store.readSettings(env.DB);
  if (!channel) return;
  const uploads = await monidUploads(env, channel.id);
  await store.touchWatchReport(env.DB, true);
  if (uploads?.length) await settle(env, await store.listWaiting(env.DB), uploads);
}

/** Publishes the page, then posts it, then picks its colours. The page is useful even if a later step fails. */
export async function goLive(env: Bindings, release: Release, video: Video): Promise<void> {
  const { telegram } = await store.readSettings(env.DB);
  // The page follows what was actually uploaded, because titles often change at the last minute.
  const description = pageDescription(video.description ?? "", release.slug);
  const hashtags = hashtagsIn(video.description ?? "");
  const live = await store.markLive(env.DB, release.slug, {
    video,
    title: video.title || release.title,
    description: description || release.description,
    hashtags: hashtags.length > 0 ? hashtags : release.hashtags,
    queueTelegram: telegram !== null,
  });
  if (!live) return;
  logEvent("release_live", { slug: live.slug, video: video.id });
  await attempt("send_post", () => sendPost(env, live.slug));
  await attempt("paint_page", () => paintPage(env, live));
}

async function sendQueuedPosts(env: Bindings): Promise<void> {
  await store.failStuckPosts(env.DB);
  for (const slug of await store.listQueuedPosts(env.DB)) await sendPost(env, slug);
}

export async function sendPost(env: Bindings, slug: string): Promise<void> {
  const token = env.TELEGRAM_BOT_TOKEN;
  const { telegram } = await store.readSettings(env.DB);
  if (!token || !telegram) return;
  const release = await store.claimPost(env.DB, slug);
  if (!release) return;

  try {
    try {
      await postRelease(token, telegram.id, release, siteUrl(env));
    } catch (error) {
      // Telegram gives a group a new id when it grows into a "supergroup". Follow it.
      const newGroupId = error instanceof TelegramError ? error.newGroupId : undefined;
      if (!newGroupId) throw error;
      await store.saveSettings(env.DB, { telegram: { ...telegram, id: newGroupId } });
      await postRelease(token, newGroupId, release, siteUrl(env));
    }
    await store.markPosted(env.DB, slug);
    logEvent("telegram_posted", { slug });
  } catch (error) {
    const canRetry = error instanceof TelegramError && error.canRetry;
    await store.markPostFailed(env.DB, slug, errorText(error), canRetry);
    logEvent("telegram_failed", { slug, canRetry, error: errorText(error) });
  }
}

async function paintNextPage(env: Bindings): Promise<void> {
  const release = await store.nextWithoutTheme(env.DB);
  if (release) await paintPage(env, release);
}

async function paintPage(env: Bindings, release: Release): Promise<void> {
  if (!release.video) return;
  // Save the default first: if reading the picture runs out of time, the timer won't try it forever.
  await store.saveTheme(env.DB, release.slug, DEFAULT_THEMES[release.kind]);
  await store.saveTheme(env.DB, release.slug, await themeFromCover(release.video.id, release.kind));
}
