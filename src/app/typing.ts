import type { Aside } from "./aside";

/** How the guide reads typing itself: slips, shouting, second thoughts, and people who talk to it. */

const COMMON_WORDS = [
  "about", "after", "alone", "before", "dance", "dream", "family", "father", "film", "friend", "ghost", "girl", "grandfather",
  "grandmother", "happy", "heart", "home", "horror", "journey", "last", "letter", "lonely", "love", "moon", "mother", "movie",
  "music", "night", "people", "rain", "river", "robot", "school", "short", "sister", "brother", "song", "story", "street",
  "summer", "train", "village", "wedding", "winter", "with", "world",
];
const KNOWN = new Set(COMMON_WORDS);

/** Finds swapped or doubled letters, like "flim" or "loove". Anything less certain stays unmentioned. */
export function typoOf(word: string): string | null {
  const typed = word.toLowerCase();
  if (typed.length < 4 || KNOWN.has(typed) || !/^[a-z]+$/.test(typed)) return null;
  for (let i = 0; i < typed.length - 1; i += 1) {
    const swapped = typed.slice(0, i) + typed.charAt(i + 1) + typed.charAt(i) + typed.slice(i + 2);
    if (swapped !== typed && KNOWN.has(swapped)) return swapped;
  }
  const single = (text: string) => text.replace(/(.)\1+/g, "$1");
  return COMMON_WORDS.find((known) => typed.length > known.length && single(typed) === single(known)) ?? null;
}

export function isMash(word: string): boolean {
  const typed = word.toLowerCase();
  if (!/^[a-z]{5,}$/.test(typed)) return false;
  return !/[aeiouy]/.test(typed) || /(.)\1{3,}/.test(typed) || /asdf|sdfg|dfgh|fghj|ghjk|hjkl|qwer|werty|zxcv|xcvb/.test(typed);
}

const SMALL_TALK: { heard: RegExp; answer: Aside }[] = [
  { heard: /^(?:hi+|hello|hey+|hola|namaste|namaskaram|నమస్కారం|नमस्ते)[!. ]*$/iu, answer: { line: "Hello to you too! So, song or film?", feeling: "delighted", move: "hop" } },
  { heard: /\bhow are you\b/i, answer: { line: "Glowing, thanks! And you?", feeling: "delighted", move: "sway" } },
  { heard: /\b(?:who|what) are you\b|\byour name\b/i, answer: { line: "I’m your guide. You bring the idea, I do the rest.", feeling: "warm", accent: "soft-nod" } },
  { heard: /\b(?:thanks|thank you|thx)\b/i, answer: { line: "Any time!", feeling: "warm", move: "hop" } },
  { heard: /\b(?:bye|good ?night)[!. ]*$/i, answer: { line: "Leaving already? I’ll be here.", feeling: "deflated" } },
  { heard: /\b(?:i don'?t know|no idea|idk)\b/i, answer: { line: "That’s fine. What did you see on the way home?", feeling: "curious", accent: "tilt" } },
];

/** Reads the newest change. Returns null when there's nothing worth a remark. */
export function readTyping(before: string, now: string): Aside | null {
  for (const { heard, answer } of SMALL_TALK) if (heard.test(now) && !heard.test(before)) return { hold: 3, ...answer };

  const finishedWord = /\s$/.test(now) && now.length > before.length;
  const word = /([\p{L}\p{M}]+)\s*$/u.exec(now)?.[1] ?? "";
  if (isMash(word) && !isMash(/([\p{L}\p{M}]+)\s*$/u.exec(before)?.[1] ?? "")) {
    return { line: "Is the cat on the keyboard?", feeling: "startled", hold: 2, move: "wobble" };
  }
  if (finishedWord) {
    const meant = typoOf(word);
    if (meant) return { line: `Did you mean “${meant}”? I get it anyway.`, feeling: "curious", hold: 3, accent: "tilt" };
    const letters = now.replace(/[^A-Za-z]/g, "");
    if (letters.length >= 8 && letters === letters.toUpperCase()) {
      return { line: "Why are we shouting?", feeling: "startled", hold: 2, move: "wobble" };
    }
  }
  return null;
}
