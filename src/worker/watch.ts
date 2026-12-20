import { hashtagsIn, pageDescription } from "../shared/text";
import type { Release, Video } from "../shared/types";
import { type Bindings, errorText, logEvent, siteUrl } from "./env";
import { findMatch } from "./match";
import * as store from "./store";
import { postRelease, TelegramError } from "./telegram";
import { DEFAULT_THEMES, themeFromCover } from "./theme";
import { pickCover, readUploads, type Upload } from "./youtube";

/** Everything the two minute timer does. Each part can fail without stopping the others. */
export async function runTimer(env: Bindings): Promise<void> {
  await attempt("check_channel", () => checkChannel(env));
  await attempt("send_posts", () => sendQueuedPosts(env));
  await attempt("paint_page", () => paintNextPage(env));
}

async function attempt(step: string, work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (error) {
    logEvent("timer_step_failed", { step, error: errorText(error) });
  }
}

/** Reads the channel's newest uploads and publishes the page of any release they belong to. */
export async function checkChannel(env: Bindings): Promise<void> {
  const [{ channel }, waiting] = await Promise.all([store.readSettings(env.DB), store.listWaiting(env.DB)]);
  if (!channel || waiting.length === 0) return;

  let uploads: Upload[];
  try {
    ({ uploads } = await readUploads(channel.id, env.MONID_API_KEY));
  } catch (error) {
    await store.saveWatchReport(env.DB, { checkedAt: new Date().toISOString(), error: errorText(error) });
    logEvent("channel_check_failed", { error: errorText(error) });
    return;
  }
  await store.saveWatchReport(env.DB, { checkedAt: new Date().toISOString(), error: null });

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
