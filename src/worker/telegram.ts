import { releaseUrl } from "../shared/text";
import type { Release, TelegramGroup } from "../shared/types";
import { errorText } from "./env";

const CAPTION_LIMIT = 1024;

interface Reply<T> {
  ok: boolean;
  result?: T;
  error_code?: number;
  description?: string;
  parameters?: { migrate_to_chat_id?: number };
}

interface Chat {
  id: number;
  type: string;
  title?: string;
}

interface UpdatePart {
  chat?: Chat;
  /** Set when a group grew into a supergroup and got a new id. */
  migrate_to_chat_id?: number;
  new_chat_member?: { status: string };
}

export type Update = Record<string, UpdatePart | number>;

export class TelegramError extends Error {
  constructor(
    message: string,
    /** True only when Telegram clearly refused for now, so sending again can't create a second post. */
    readonly canRetry: boolean,
    readonly newGroupId?: number,
  ) {
    super(message);
  }
}

async function call<T>(token: string, method: string, body: Record<string, unknown> = {}): Promise<T> {
  let response: Response;
  let reply: Reply<T>;
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    reply = await response.json<Reply<T>>();
  } catch (error) {
    // Network errors can quote the address, and the address contains the token.
    throw new TelegramError(`Telegram didn't answer (${errorText(error).replaceAll(token, "…")}).`, false);
  }
  if (reply.ok && reply.result !== undefined) return reply.result;
  const code = reply.error_code ?? response.status;
  throw new TelegramError(explain(code, reply.description), code === 429 || code >= 500, reply.parameters?.migrate_to_chat_id);
}

function explain(code: number, description = "Unknown error"): string {
  if (code === 401) return "Telegram rejected the bot token. Check TELEGRAM_BOT_TOKEN in .env.local.";
  if (code === 403) return "The bot isn't in the group any more. Add it again, then retry.";
  if (/not enough rights/i.test(description)) return "The bot can't post in this group. Make it an admin.";
  if (/chat not found/i.test(description)) return "Telegram can't find the group. Add the bot, then find the group again.";
  return `Telegram said: ${description}`;
}

/** Telegram only reveals groups where something happened recently, such as the bot being added. */
export async function findGroups(token: string): Promise<TelegramGroup[]> {
  return groupsIn(await call<Update[]>(token, "getUpdates", { allowed_updates: ["message", "my_chat_member", "channel_post"] }));
}

export function groupsIn(updates: Update[]): TelegramGroup[] {
  const groups = new Map<number, TelegramGroup>();
  for (const part of updates.flatMap((update) => Object.values(update))) {
    if (typeof part !== "object" || !part.chat || part.chat.type === "private") continue;
    const { id, title = "Untitled group" } = part.chat;
    const gone = part.migrate_to_chat_id !== undefined || ["left", "kicked"].includes(part.new_chat_member?.status ?? "");
    if (gone) groups.delete(id);
    else groups.set(id, { id, title });
  }
  return [...groups.values()];
}

export async function sendTest(token: string, groupId: number): Promise<void> {
  await call(token, "sendMessage", {
    chat_id: groupId,
    text: "Onesheet is connected. New release pages will be posted here.",
  });
}

export async function postRelease(token: string, groupId: number, release: Release, siteUrl: string): Promise<void> {
  const caption = buildCaption(release);
  const buttons = [[{ text: "Open release page", url: releaseUrl(siteUrl, release.slug) }]];
  if (release.video) buttons.push([{ text: "Watch on YouTube", url: `https://youtu.be/${release.video.id}` }]);
  const shared = { chat_id: groupId, parse_mode: "HTML", reply_markup: { inline_keyboard: buttons } };

  if (release.video) {
    try {
      await call(token, "sendPhoto", { ...shared, photo: release.video.cover, caption });
      return;
    } catch (error) {
      // A brand new thumbnail is sometimes not downloadable yet. The post matters more than the picture.
      const photoProblem = error instanceof TelegramError && /image|photo|url content|file identifier/i.test(error.message);
      if (!photoProblem) throw error;
    }
  }
  await call(token, "sendMessage", { ...shared, text: caption });
}

export function buildCaption(release: Pick<Release, "kind" | "title" | "description" | "hashtags">): string {
  const heading = `<b>${escapeHtml(release.title)}</b>`;
  const opening = release.description.split(/\n\s*\n/, 1)[0] ?? "";
  const intro = release.kind === "song" ? "New song out now" : "New short film out now";
  const tags = release.hashtags.slice(0, 5).join(" ");
  const short = opening.length > 400 ? `${opening.slice(0, 397).trimEnd()}…` : opening;
  const caption = [intro, heading, escapeHtml(short), escapeHtml(tags)].filter(Boolean).join("\n\n");
  return caption.length <= CAPTION_LIMIT ? caption : `${intro}\n\n${heading}`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
