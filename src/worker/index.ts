import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { cleanHashtags, makeSlug, releaseUrl, TITLE_LIMIT, youtubeDescription } from "../shared/text";
import type { PublicRelease, Release, Session } from "../shared/types";
import { isUnlocked, lock, unlock } from "./auth";
import { type Bindings, errorText, logEvent, siteUrl } from "./env";
import { ideaRequest, NoIdeasError, writeIdeas } from "./ideas";
import { renderMissingPage, renderReleasePage } from "./page/render";
import { sense, senseRequest } from "./sense";
import * as store from "./store";
import { inventTopic, surpriseRequest } from "./surprise";
import { findGroups, sendTest, TelegramError } from "./telegram";
import { checkChannel, goLive, runTimer, sendPost, wakeWatcher } from "./watch";
import { lookupVideo, resolveChannel, YouTubeError } from "./youtube";

/** Visitors without the passcode share this many idea requests a day, so the studio never runs out. */
const VISITOR_IDEAS_PER_DAY = 150;
/** Reactions are tiny, but they share Cloudflare's free allowance with the backup idea writer. */
const REACTIONS_PER_DAY = 900;

const credits = z
  .array(z.object({ role: z.string().trim().min(1).max(60), name: z.string().trim().min(1).max(120) }))
  .max(30);
const links = z
  .array(
    z.object({
      label: z.string().trim().min(1).max(60),
      url: z.url({ protocol: /^https?$/, error: "Links must start with https://" }).max(500),
    }),
  )
  .max(20);

const newRelease = z.object({
  kind: z.enum(["song", "film"]),
  topic: z.string().max(300).default(""),
  title: z.string().trim().min(1, "Add a title.").max(TITLE_LIMIT, `YouTube allows ${TITLE_LIMIT} characters in a title.`),
  description: z.string().trim().min(1, "Add a description.").max(4000, "Keep the description under 4,000 characters."),
  hashtags: z.array(z.string().max(100)).max(15),
});

const settingsChange = z.object({
  studioName: z.string().trim().min(1, "Add the studio's name.").max(80).optional(),
  credits: credits.optional(),
  links: links.optional(),
  telegram: z.object({ id: z.number().int(), title: z.string().max(200) }).nullable().optional(),
});

const app = new Hono<{ Bindings: Bindings }>();

async function body<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const result = schema.safeParse(await request.json().catch(() => null));
  if (result.success) return result.data;
  throw new HTTPException(400, { message: result.error.issues[0]?.message ?? "Something in the form isn't right." });
}

app.onError((error, c) => {
  if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
  if (error instanceof YouTubeError || error instanceof TelegramError) return c.json({ error: error.message }, 422);
  if (error instanceof NoIdeasError) return c.json({ error: error.message }, 503);
  logEvent("request_failed", { path: c.req.path, error: errorText(error) });
  return c.json({ error: "Something broke on our side. Try again." }, 500);
});

app.get("/r/:slug", async (c) => {
  const [release, settings] = await Promise.all([
    store.getRelease(c.env.DB, c.req.param("slug")),
    store.readSettings(c.env.DB),
  ]);
  if (!release) return renderMissingPage();
  return renderReleasePage(release, { studioName: settings.studioName, siteUrl: siteUrl(c.env) });
});

/** The "Coming soon" page asks this every few seconds and reloads once the answer is yes. */
app.get("/api/releases/:slug/live", async (c) => {
  const release = await store.getRelease(c.env.DB, c.req.param("slug"));
  return c.json({ live: release?.status === "live" }, 200, { "cache-control": "no-store" });
});

app.get("/api/session", async (c) => {
  const unlocked = await isUnlocked(c);
  const [settings, watch] = unlocked
    ? await Promise.all([store.readSettings(c.env.DB), store.readWatchReport(c.env.DB)])
    : [null, null];
  const session: Session = {
    unlocked,
    siteUrl: siteUrl(c.env),
    settings,
    watch,
    telegramReady: unlocked && Boolean(c.env.TELEGRAM_BOT_TOKEN),
  };
  return c.json(session);
});

app.post("/api/session", async (c) => {
  const { success } = await c.env.LOGIN_LIMIT.limit({ key: c.req.header("cf-connecting-ip") ?? "local" });
  if (!success) throw new HTTPException(429, { message: "Too many tries. Wait a minute, then try again." });
  const { passcode } = await body(c.req.raw, z.object({ passcode: z.string().min(1, "Enter the passcode.").max(200) }));
  if (!c.env.STUDIO_PASSCODE) throw new HTTPException(503, { message: "Set STUDIO_PASSCODE in .env.local, then deploy again." });
  if (!(await unlock(c, passcode))) throw new HTTPException(401, { message: "That passcode isn't right." });
  return c.json({ ok: true });
});

app.delete("/api/session", (c) => {
  lock(c);
  return c.json({ ok: true });
});

app.post("/api/ideas", async (c) => {
  const request = await body(c.req.raw, ideaRequest);
  const { success } = await c.env.IDEAS_LIMIT.limit({ key: c.req.header("cf-connecting-ip") ?? "local" });
  if (!success) throw new HTTPException(429, { message: "That's a lot of shuffling. Wait a minute, then try again." });
  if (!(await isUnlocked(c)) && (await store.countUse(c.env.DB, "ideas")) > VISITOR_IDEAS_PER_DAY) {
    throw new HTTPException(429, { message: "Today's free ideas for visitors are used up. They reset at midnight UTC." });
  }
  return c.json({ ideas: await writeIdeas(c.env, request) });
});

/** The guide's reaction to a half-typed idea. Nothing is stored, and any problem just means no remark. */
app.post("/api/sense", async (c) => {
  const request = await body(c.req.raw, senseRequest);
  const { success } = await c.env.SENSE_LIMIT.limit({ key: c.req.header("cf-connecting-ip") ?? "local" });
  if (!success || (await store.countUse(c.env.DB, "sense")) > REACTIONS_PER_DAY) return c.json({ sense: null });
  const reaction = await sense(c.env, request).catch((error: unknown) => {
    logEvent("sense_failed", { error: errorText(error) });
    return null;
  });
  return c.json({ sense: reaction });
});

/** A topic for "Surprise me". Without one, the page falls back to its own examples. */
app.post("/api/surprise", async (c) => {
  const request = await body(c.req.raw, surpriseRequest);
  const { success } = await c.env.SENSE_LIMIT.limit({ key: c.req.header("cf-connecting-ip") ?? "local" });
  if (!success || (await store.countUse(c.env.DB, "sense")) > REACTIONS_PER_DAY) return c.json({ topic: null });
  const topic = await inventTopic(c.env, request).catch((error: unknown) => {
    logEvent("surprise_failed", { error: errorText(error) });
    return null;
  });
  return c.json({ topic });
});

app.get("/api/releases", async (c) => {
  const unlocked = await isUnlocked(c);
  const releases = await store.listReleases(c.env.DB, { liveOnly: !unlocked });
  return c.json({ releases: unlocked ? releases : releases.map(toPublic) });
});

/** Visitors only get what the page shows. Telegram errors and unconfirmed uploads stay private. */
function toPublic({ slug, kind, title, status, video, liveAt }: Release): PublicRelease {
  return { slug, kind, title, status, video, liveAt };
}

// Everything below changes something, so it needs the passcode.
app.use("/api/*", async (c, next) => {
  if (!(await isUnlocked(c))) throw new HTTPException(401, { message: "Enter the studio passcode first." });
  await next();
});

async function releaseOr404(env: Bindings, slug: string): Promise<Release> {
  const release = await store.getRelease(env.DB, slug);
  if (!release) throw new HTTPException(404, { message: "That release no longer exists." });
  return release;
}

app.post("/api/releases", async (c) => {
  const { topic, ...idea } = await body(c.req.raw, newRelease);
  const settings = await store.readSettings(c.env.DB);
  const release = await store.createRelease(c.env.DB, {
    ...idea,
    hashtags: cleanHashtags(idea.hashtags),
    slug: makeSlug(idea.title, topic, idea.kind),
    credits: settings.credits,
    links: settings.links,
  });
  const url = releaseUrl(siteUrl(c.env), release.slug);
  c.executionCtx.waitUntil(wakeWatcher(c.env));
  return c.json({ release, url, youtubeDescription: youtubeDescription(release, url) }, 201);
});

app.patch("/api/releases/:slug", async (c) => {
  const { slug } = await releaseOr404(c.env, c.req.param("slug"));
  const change = await body(c.req.raw, z.object({ credits, links }));
  await store.saveExtras(c.env.DB, slug, change.credits, change.links);
  return c.json({ release: await releaseOr404(c.env, slug) });
});

app.delete("/api/releases/:slug", async (c) => {
  await store.deleteRelease(c.env.DB, c.req.param("slug"));
  return c.json({ ok: true });
});

app.post("/api/releases/check", async (c) => {
  const { channel } = await store.readSettings(c.env.DB);
  if (!channel) throw new HTTPException(422, { message: "Save your YouTube channel in Settings first." });
  await checkChannel(c.env, { askedByPerson: true });
  c.executionCtx.waitUntil(wakeWatcher(c.env));
  return c.json({ releases: await store.listReleases(c.env.DB, { liveOnly: false }), watch: await store.readWatchReport(c.env.DB) });
});

app.post("/api/releases/:slug/candidate", async (c) => {
  const release = await releaseOr404(c.env, c.req.param("slug"));
  const { accept } = await body(c.req.raw, z.object({ accept: z.boolean() }));
  if (release.candidate && accept) await goLive(c.env, release, release.candidate);
  else await store.rejectCandidate(c.env.DB, release.slug);
  return c.json({ release: await releaseOr404(c.env, release.slug) });
});

app.post("/api/releases/:slug/video", async (c) => {
  const release = await releaseOr404(c.env, c.req.param("slug"));
  const { url } = await body(c.req.raw, z.object({ url: z.string().trim().min(1, "Paste the video's link.").max(300) }));
  const video = await lookupVideo(url);
  if ((await store.listUsedVideoIds(c.env.DB)).includes(video.id)) {
    throw new HTTPException(409, { message: "That video already has a release page." });
  }
  await goLive(c.env, release, video);
  return c.json({ release: await releaseOr404(c.env, release.slug) });
});

app.post("/api/releases/:slug/post", async (c) => {
  const { slug } = await releaseOr404(c.env, c.req.param("slug"));
  const { telegram } = await store.readSettings(c.env.DB);
  if (!telegram) throw new HTTPException(422, { message: "Pick a Telegram group in Settings first." });
  await store.queuePost(c.env.DB, slug);
  await sendPost(c.env, slug);
  return c.json({ release: await releaseOr404(c.env, slug) });
});

app.patch("/api/settings", async (c) => {
  const change = await body(c.req.raw, settingsChange);
  return c.json({ settings: await store.saveSettings(c.env.DB, change) });
});

app.put("/api/settings/channel", async (c) => {
  const { link } = await body(c.req.raw, z.object({ link: z.string().trim().min(1, "Paste your channel's link.").max(300) }));
  return c.json({ settings: await store.saveSettings(c.env.DB, { channel: await resolveChannel(link, c.env.MONID_API_KEY) }) });
});

function botToken(env: Bindings): string {
  if (!env.TELEGRAM_BOT_TOKEN) {
    throw new HTTPException(422, { message: "Set TELEGRAM_BOT_TOKEN in .env.local, then deploy again." });
  }
  return env.TELEGRAM_BOT_TOKEN;
}

app.get("/api/settings/telegram/groups", async (c) => c.json({ groups: await findGroups(botToken(c.env)) }));

app.post("/api/settings/telegram/test", async (c) => {
  const { telegram } = await store.readSettings(c.env.DB);
  if (!telegram) throw new HTTPException(422, { message: "Pick a group first." });
  await sendTest(botToken(c.env), telegram.id);
  return c.json({ ok: true });
});

app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));

export { Watcher } from "./watcher";

export default {
  fetch: app.fetch,
  async scheduled(_controller, env) {
    await runTimer(env);
  },
} satisfies ExportedHandler<Bindings>;
