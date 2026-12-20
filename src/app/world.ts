import type { Aside } from "./aside";

/** What the guide knows about the world outside the browser: the clock, the calendar and the moon. */

export type DayPart = "late night" | "morning" | "afternoon" | "evening" | "night";

export function dayPart(hour: number): DayPart {
  if (hour < 5) return "late night";
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return hour < 21 ? "evening" : "night";
}

const LUNAR_MONTH_DAYS = 29.530588853;
const KNOWN_NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);

/** Days since the last new moon. Accurate to about half a day, which is enough to say "tonight". */
export function moonAge(date: Date): number {
  const days = (date.getTime() - KNOWN_NEW_MOON) / 86_400_000;
  return ((days % LUNAR_MONTH_DAYS) + LUNAR_MONTH_DAYS) % LUNAR_MONTH_DAYS;
}

export function moonTonight(date: Date): "full" | "new" | null {
  const age = moonAge(date);
  if (Math.abs(age - LUNAR_MONTH_DAYS / 2) < 0.8) return "full";
  return age < 0.8 || age > LUNAR_MONTH_DAYS - 0.8 ? "new" : null;
}

/** Days that fall on the same date every year. Others move with the calendar, so they're left out. */
const SPECIAL_DAYS: Record<string, string> = {
  "1-1": "Happy New Year! What’s the first thing you’ll make?",
  "1-14": "Happy Sankranti! Kites make great songs.",
  "1-26": "Happy Republic Day! What are we making?",
  "2-14": "It’s Valentine’s Day. Love song, maybe?",
  "8-15": "Happy Independence Day! What are we making?",
  "10-31": "It’s Halloween. Something spooky?",
  "12-24": "It’s Christmas Eve! Something cosy?",
  "12-25": "Merry Christmas! What are we making?",
  "12-31": "Last day of the year. Make it count!",
};

export function greeting(date: Date): Aside {
  const hello = { feeling: "delighted", hold: 3, move: "hop" } as const;
  const special = SPECIAL_DAYS[`${date.getMonth() + 1}-${date.getDate()}`];
  if (special) return { ...hello, line: special };

  const part = dayPart(date.getHours());
  const isDark = part === "night" || part === "late night";
  const moon = moonTonight(date);
  if (isDark && moon === "full") return { ...hello, line: "Full moon tonight! That’s a song already." };
  if (isDark && moon === "new") return { ...hello, feeling: "calm", line: "No moon tonight. Good night for a spooky film." };

  const day = date.getDay();
  if (part === "late night") return { ...hello, feeling: "warm", line: "Still up? Late-night ideas are the best ones." };
  if (day === 1 && part === "morning") return { ...hello, line: "Monday morning! Let’s start with something good." };
  if (day === 5 && part === "evening") return { ...hello, line: "Friday evening! Something fun?" };
  if (day === 0 && part === "evening") return { ...hello, feeling: "warm", line: "Sunday evening. What are you making?" };
  if (part === "morning") return { ...hello, line: "Good morning! What are you making?" };
  if (part === "afternoon") return { ...hello, line: "Good afternoon! What are you making?" };
  if (part === "evening") return { ...hello, line: "Good evening! What are you making?" };
  return { ...hello, feeling: "warm", line: "Quiet night. What are you making?" };
}

/** Said one after another while nothing happens. The last one is falling asleep. */
export function idleLines(date: Date): Aside[] {
  const byTime: Record<DayPart, Aside> = {
    "late night": { line: "It’s late. I’ll keep the light on for you.", feeling: "warm" },
    morning: { line: "Need a coffee first? Me too.", feeling: "warm" },
    afternoon: { line: "Slow afternoon. Want to try a silly idea?", feeling: "curious" },
    evening: { line: "What happened today? There’s a song in it.", feeling: "curious" },
    night: { line: "Listen… it’s quiet. Good for a lullaby.", feeling: "calm" },
  };
  return [
    { line: "Stuck? Start with a place you miss.", feeling: "curious", hold: 600, accent: "tilt" },
    { ...byTime[dayPart(date.getHours())], hold: 600, accent: "glance" },
    { line: "I’ll just float here. Gravity can wait.", feeling: "calm", hold: 600, move: "hop" },
    { line: "Zzz…", feeling: "docile", hold: 3600 },
  ];
}

/** Said when someone returns to the tab. Short trips don't get a comment. */
export function welcomeBack(awayMs: number, date: Date): Aside | null {
  const minutes = Math.round(awayMs / 60_000);
  if (awayMs < 20_000) return null;
  if (minutes < 2) return { line: "Welcome back!", feeling: "delighted", move: "hop" };
  if (minutes < 60) return { line: `Welcome back! That was ${minutes} minutes.`, feeling: "delighted", move: "hop" };
  return { line: `You were gone a while! It’s ${dayPart(date.getHours())} now.`, feeling: "startled", hold: 2, move: "hop" };
}
