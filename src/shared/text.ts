import type { Idea, Kind, Language } from "./types";

/** YouTube's own limit for titles. */
export const TITLE_LIMIT = 100;

const HASHTAG_JUNK = /[^\p{L}\p{M}\p{N}_]/gu;
const HASHTAG_LINE = /^(?:\s*#[\p{L}\p{M}\p{N}_\u200c\u200d]+)+\s*$/u;

export function cleanHashtags(tags: string[], limit = 10): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const tag of tags) {
    const word = tag.replace(HASHTAG_JUNK, "");
    const key = word.toLowerCase();
    if (!word || seen.has(key)) continue;
    seen.add(key);
    result.push(`#${word}`);
  }
  return result.slice(0, limit);
}

export function parseHashtags(text: string): string[] {
  return cleanHashtags(text.split(/[\s,]+/));
}

export function releaseUrl(siteUrl: string, slug: string): string {
  return `${siteUrl.replace(/\/+$/, "")}/r/${slug}`;
}

/** The text that goes into YouTube's description box. The page link is how the upload is recognised. */
export function youtubeDescription(idea: Omit<Idea, "title">, url: string): string {
  return [idea.description.trim(), `Release page: ${url}`, idea.hashtags.join(" ")].filter(Boolean).join("\n\n");
}

/** Turns a YouTube description back into page text: no page link, no trailing hashtag lines. */
export function pageDescription(text: string, slug: string): string {
  const lines = text.split(/\r?\n/).filter((line) => !line.includes(`/r/${slug}`));
  while (lines.length > 0) {
    const last = lines[lines.length - 1] ?? "";
    if (last.trim() !== "" && !HASHTAG_LINE.test(last)) break;
    lines.pop();
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function hashtagsIn(text: string): string[] {
  const found = text.match(/(?<![\p{L}\p{M}\p{N}_&/#])#[\p{L}\p{M}\p{N}_\u200c\u200d]+/gu) ?? [];
  return cleanHashtags(found);
}

/** Language tag for a piece of text, so browsers and screen readers treat each script properly. */
export function languageOf(text: string): "te" | "hi" | "en" {
  if (/\p{Script=Telugu}/u.test(text)) return "te";
  return /\p{Script=Devanagari}/u.test(text) ? "hi" : "en";
}

/** A readable, hard to guess address. Titles in Telugu or Hindi fall back to the topic, then the kind. */
export function makeSlug(title: string, topic: string, kind: string): string {
  const readable = [title, topic, kind].map(asciiSlug).find((part) => part.length >= 3) ?? "release";
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  const suffix = Array.from(bytes, (byte) => "abcdefghjkmnpqrstuvwxyz23456789"[byte % 31]).join("");
  return `${readable}-${suffix}`;
}

function asciiSlug(text: string): string {
  const slug = text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  // Cut long ones at a word, not in the middle of it.
  return slug.length <= 40 ? slug : slug.slice(0, 41).replace(/-[^-]*$/, "");
}

const FILM_WORDS = /\b(?:films?|movies?|cinema|trailer|documentary|animation)\b|ఫిల్మ్|సినిమా|చిత్రం|फ़िल्म|फिल्म|सिनेमा/iu;
const SONG_WORDS = /\b(?:songs?|track|tune|lullaby|anthem|remix)\b|పాట|गाना|गीत/iu;

/** Reads "a Telugu song about rain" and works out the rest. Anything it can't tell stays undefined. */
export function guessFrom(text: string): { kind?: Kind; language?: Language } {
  const film = text.search(FILM_WORDS);
  const song = text.search(SONG_WORDS);
  const guess: { kind?: Kind; language?: Language } = {};
  // "A film about a song" is a film: the first word wins.
  if (film >= 0 || song >= 0) guess.kind = song < 0 || (film >= 0 && film < song) ? "film" : "song";

  const named = /\b(english|telugu|hindi)\b/i.exec(text)?.[1]?.toLowerCase();
  const script = languageOf(text);
  if (named) guess.language = named === "telugu" ? "Telugu" : named === "hindi" ? "Hindi" : "English";
  else if (script !== "en") guess.language = script === "te" ? "Telugu" : "Hindi";
  return guess;
}
