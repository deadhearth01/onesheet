import { describe, expect, it } from "vitest";
import { isMash, readTyping, typoOf } from "../src/app/typing";
import { dayPart, greeting, idleLines, moonTonight, welcomeBack } from "../src/app/world";

const at = (text: string) => new Date(text);

describe("the clock and the calendar", () => {
  it("knows the part of the day", () => {
    expect([2, 8, 14, 18, 22].map(dayPart)).toEqual(["late night", "morning", "afternoon", "evening", "night"]);
  });

  it("greets by day and time", () => {
    expect(greeting(at("2026-12-21T09:00:00")).line).toContain("Monday morning");
    expect(greeting(at("2026-12-20T18:00:00")).line).toContain("Sunday evening");
    expect(greeting(at("2026-12-25T09:00:00")).line).toContain("Christmas");
    expect(greeting(at("2026-12-17T02:00:00")).line).toContain("Still up?");
  });

  it("falls asleep in the end", () => expect(idleLines(new Date()).at(-1)?.line).toBe("Zzz…"));

  it("only mentions trips that were long enough to notice", () => {
    const noon = at("2026-12-20T12:00:00");
    expect(welcomeBack(5_000, noon)).toBeNull();
    expect(welcomeBack(5 * 60_000, noon)?.line).toBe("Welcome back! That was 5 minutes.");
    expect(welcomeBack(3 * 3_600_000, noon)?.line).toContain("afternoon");
  });
});

describe("the moon", () => {
  it("matches real full and new moons", () => {
    // Dates from published moon tables: full on 24 Dec 2026, new on 9 Dec 2026.
    expect(moonTonight(at("2026-12-24T01:00:00Z"))).toBe("full");
    expect(moonTonight(at("2026-12-09T01:00:00Z"))).toBe("new");
    expect(moonTonight(at("2026-12-17T01:00:00Z"))).toBeNull();
  });
});

describe("typing", () => {
  it("spots slips without correcting real words", () => {
    expect(["flim", "abuot", "lvoe", "trian", "loove"].map(typoOf)).toEqual(["film", "about", "love", "train", "love"]);
    expect(["film", "strain", "lover", "form", "moan", "lose", "సినిమా"].map(typoOf)).toEqual(Array(7).fill(null));
  });

  it("knows mashing from words", () => {
    expect(["asdfgh", "hjklkj", "nooooo", "bcdfg"].every(isMash)).toBe(true);
    expect(["rhythm", "about", "song", "keeper"].some(isMash)).toBe(false);
  });

  it("answers people who talk to it, once", () => {
    expect(readTyping("hell", "hello")?.line).toContain("Hello to you too");
    expect(readTyping("hello", "hello ")).toBeNull();
    expect(readTyping("a flim", "a flim ")?.line).toContain("“film”");
    expect(readTyping("A SONG ABOUT", "A SONG ABOUT ")?.line).toContain("shouting");
    expect(readTyping("a song", "a song ")).toBeNull();
  });
});
