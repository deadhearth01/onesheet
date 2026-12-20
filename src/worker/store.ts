import type { Credit, Idea, Kind, Link, Release, StudioSettings, Theme, Video, WatchReport } from "../shared/types";

interface ReleaseRow {
  slug: string;
  kind: Kind;
  title: string;
  description: string;
  hashtags: string;
  credits: string;
  links: string;
  status: Release["status"];
  video: string | null;
  candidate: string | null;
  rejected_videos: string;
  theme: string | null;
  telegram_state: Release["telegramState"];
  telegram_error: string | null;
  created_at: string;
  live_at: string | null;
}

function toRelease(row: ReleaseRow): Release {
  return {
    slug: row.slug,
    kind: row.kind,
    title: row.title,
    description: row.description,
    hashtags: JSON.parse(row.hashtags) as string[],
    credits: JSON.parse(row.credits) as Credit[],
    links: JSON.parse(row.links) as Link[],
    status: row.status,
    video: row.video ? (JSON.parse(row.video) as Video) : null,
    candidate: row.candidate ? (JSON.parse(row.candidate) as Video) : null,
    theme: row.theme ? (JSON.parse(row.theme) as Theme) : null,
    telegramState: row.telegram_state,
    telegramError: row.telegram_error,
    createdAt: row.created_at,
    liveAt: row.live_at,
  };
}

const EMPTY_SETTINGS: StudioSettings = {
  studioName: "The Moon Devs",
  channel: null,
  telegram: null,
  credits: [],
  links: [],
};

export async function readSettings(db: D1Database): Promise<StudioSettings> {
  return { ...EMPTY_SETTINGS, ...(await readValue<Partial<StudioSettings>>(db, "studio")) };
}

export async function saveSettings(db: D1Database, change: Partial<StudioSettings>): Promise<StudioSettings> {
  const settings = { ...(await readSettings(db)), ...change };
  await writeValue(db, "studio", settings);
  return settings;
}

export const readWatchReport = (db: D1Database) => readValue<WatchReport>(db, "watch");
export const saveWatchReport = (db: D1Database, report: WatchReport) => writeValue(db, "watch", report);

/** Updates only the times of the last looks, so a quick look and a full check can't undo each other. */
export async function touchWatchReport(db: D1Database, askedMonid: boolean): Promise<void> {
  await db
    .prepare(
      `INSERT INTO settings (key, value) VALUES ('watch', json_object('checkedAt', ?1, 'error', NULL))
       ON CONFLICT (key) DO UPDATE SET value = json_set(value, '$.checkedAt', ?1, '$.error', NULL)`,
    )
    .bind(new Date().toISOString())
    .run();
  if (!askedMonid) return;
  await db
    .prepare("UPDATE settings SET value = json_set(value, '$.secondLookAt', ?) WHERE key = 'watch'")
    .bind(new Date().toISOString())
    .run();
}

async function readValue<T>(db: D1Database, key: string): Promise<T | null> {
  const value = await db.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first<string>("value");
  return value ? (JSON.parse(value) as T) : null;
}

async function writeValue(db: D1Database, key: string, value: unknown): Promise<void> {
  await db
    .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value")
    .bind(key, JSON.stringify(value))
    .run();
}

export interface NewRelease extends Idea {
  slug: string;
  kind: Kind;
  credits: Credit[];
  links: Link[];
}

export async function createRelease(db: D1Database, release: NewRelease): Promise<Release> {
  const row = await db
    .prepare(
      `INSERT INTO releases (slug, kind, title, description, hashtags, credits, links, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
    )
    .bind(
      release.slug,
      release.kind,
      release.title,
      release.description,
      JSON.stringify(release.hashtags),
      JSON.stringify(release.credits),
      JSON.stringify(release.links),
      new Date().toISOString(),
    )
    .first<ReleaseRow>();
  if (!row) throw new Error("The release was not saved.");
  return toRelease(row);
}

export async function getRelease(db: D1Database, slug: string): Promise<Release | null> {
  const row = await db.prepare("SELECT * FROM releases WHERE slug = ?").bind(slug).first<ReleaseRow>();
  return row ? toRelease(row) : null;
}

export async function listReleases(db: D1Database, options: { liveOnly: boolean }): Promise<Release[]> {
  const filter = options.liveOnly ? "WHERE status = 'live'" : "";
  const { results } = await db
    .prepare(`SELECT * FROM releases ${filter} ORDER BY COALESCE(live_at, created_at) DESC LIMIT 50`)
    .all<ReleaseRow>();
  return results.map(toRelease);
}

export async function deleteRelease(db: D1Database, slug: string): Promise<void> {
  await db.prepare("DELETE FROM releases WHERE slug = ?").bind(slug).run();
}

export async function saveExtras(db: D1Database, slug: string, credits: Credit[], links: Link[]): Promise<void> {
  await db
    .prepare("UPDATE releases SET credits = ?, links = ? WHERE slug = ?")
    .bind(JSON.stringify(credits), JSON.stringify(links), slug)
    .run();
}

/** Releases still looking for their upload, with the videos someone already said no to. */
export async function listWaiting(db: D1Database): Promise<{ release: Release; rejected: string[] }[]> {
  const { results } = await db
    .prepare("SELECT * FROM releases WHERE status IN ('waiting', 'review') ORDER BY created_at")
    .all<ReleaseRow>();
  return results.map((row) => ({ release: toRelease(row), rejected: JSON.parse(row.rejected_videos) as string[] }));
}

export async function listUsedVideoIds(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT json_extract(video, '$.id') AS id FROM releases WHERE video IS NOT NULL")
    .all<{ id: string }>();
  return results.map(({ id }) => id);
}

export async function setCandidate(db: D1Database, slug: string, candidate: Video): Promise<void> {
  await db
    .prepare("UPDATE releases SET status = 'review', candidate = ? WHERE slug = ? AND status IN ('waiting', 'review')")
    .bind(JSON.stringify(candidate), slug)
    .run();
}

export async function rejectCandidate(db: D1Database, slug: string): Promise<void> {
  await db
    .prepare(
      `UPDATE releases
       SET status = 'waiting',
           rejected_videos = json_insert(rejected_videos, '$[#]', json_extract(candidate, '$.id')),
           candidate = NULL
       WHERE slug = ? AND status = 'review' AND candidate IS NOT NULL`,
    )
    .bind(slug)
    .run();
}

export interface LiveContent extends Idea {
  video: Video;
  queueTelegram: boolean;
}

/**
 * Publishes the page. The timer and a "Check now" click can arrive together,
 * so only the caller that flips the status gets the release back.
 */
export async function markLive(db: D1Database, slug: string, content: LiveContent): Promise<Release | null> {
  const row = await db
    .prepare(
      `UPDATE releases
       SET status = 'live', video = ?, candidate = NULL, title = ?, description = ?, hashtags = ?,
           live_at = ?, telegram_state = ?
       WHERE slug = ? AND status IN ('waiting', 'review') RETURNING *`,
    )
    .bind(
      JSON.stringify(content.video),
      content.title,
      content.description,
      JSON.stringify(content.hashtags),
      new Date().toISOString(),
      content.queueTelegram ? "queued" : "none",
      slug,
    )
    .first<ReleaseRow>();
  return row ? toRelease(row) : null;
}

export async function saveTheme(db: D1Database, slug: string, theme: Theme): Promise<void> {
  await db.prepare("UPDATE releases SET theme = ? WHERE slug = ?").bind(JSON.stringify(theme), slug).run();
}

export async function nextWithoutTheme(db: D1Database): Promise<Release | null> {
  const row = await db
    .prepare("SELECT * FROM releases WHERE status = 'live' AND theme IS NULL LIMIT 1")
    .first<ReleaseRow>();
  return row ? toRelease(row) : null;
}

const MAX_TELEGRAM_ATTEMPTS = 5;

export async function listQueuedPosts(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT slug FROM releases WHERE telegram_state = 'queued' ORDER BY live_at LIMIT 5")
    .all<{ slug: string }>();
  return results.map(({ slug }) => slug);
}

/** Takes the post off the queue before sending, so two runs can never send it twice. */
export async function claimPost(db: D1Database, slug: string): Promise<Release | null> {
  const row = await db
    .prepare(
      `UPDATE releases
       SET telegram_state = 'sending', telegram_attempts = telegram_attempts + 1, telegram_at = ?, telegram_error = NULL
       WHERE slug = ? AND status = 'live' AND telegram_state = 'queued' RETURNING *`,
    )
    .bind(new Date().toISOString(), slug)
    .first<ReleaseRow>();
  return row ? toRelease(row) : null;
}

export async function queuePost(db: D1Database, slug: string): Promise<void> {
  await db
    .prepare(
      `UPDATE releases SET telegram_state = 'queued', telegram_attempts = 0
       WHERE slug = ? AND status = 'live' AND telegram_state <> 'sending'`,
    )
    .bind(slug)
    .run();
}

export async function markPosted(db: D1Database, slug: string): Promise<void> {
  await db.prepare("UPDATE releases SET telegram_state = 'sent', telegram_error = NULL WHERE slug = ?").bind(slug).run();
}

export async function markPostFailed(db: D1Database, slug: string, error: string, retry: boolean): Promise<void> {
  await db
    .prepare(
      `UPDATE releases
       SET telegram_state = CASE WHEN ? AND telegram_attempts < ${MAX_TELEGRAM_ATTEMPTS} THEN 'queued' ELSE 'failed' END,
           telegram_error = ?
       WHERE slug = ?`,
    )
    .bind(retry ? 1 : 0, error, slug)
    .run();
}

/** A post stuck on "sending" may or may not have arrived. Don't resend it; let a person look. */
export async function failStuckPosts(db: D1Database): Promise<void> {
  const fiveMinutesAgo = new Date(Date.now() - 5 * 60_000).toISOString();
  await db
    .prepare(
      `UPDATE releases SET telegram_state = 'failed', telegram_error = ?
       WHERE telegram_state = 'sending' AND telegram_at < ?`,
    )
    .bind("The connection dropped while posting. Check the group before posting again.", fiveMinutesAgo)
    .run();
}

/** Monid's free limits are 200 calls a day and 50 an hour, both on UTC. Stop before reaching either. */
const MONID_PER_DAY = 170;
const MONID_PER_HOUR = 45;

/** Takes one call from Monid's allowance. False means it's used up for now, so don't call. */
export async function takeMonidCall(db: D1Database): Promise<boolean> {
  if ((await countUse(db, "monid-hour", "hour")) > MONID_PER_HOUR) return false;
  return (await countUse(db, "monid")) <= MONID_PER_DAY;
}

/** Counts one use of a shared allowance and returns the total for this day or hour. */
export async function countUse(
  db: D1Database,
  allowance: "ideas" | "sense" | "monid" | "monid-hour",
  period: "day" | "hour" = "day",
): Promise<number> {
  const today = `${new Date().toISOString().slice(0, period === "day" ? 10 : 13)} ${allowance}`;
  const count = await db
    .prepare(
      `INSERT INTO visitor_usage (day, count) VALUES (?, 1)
       ON CONFLICT (day) DO UPDATE SET count = count + 1 RETURNING count`,
    )
    .bind(today)
    .first<number>("count");
  return count ?? 0;
}
