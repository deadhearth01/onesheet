import { describe, expect, it } from "vitest";
import { cleanHashtags, guessFrom, hashtagsIn, languageOf, makeSlug, pageDescription, youtubeDescription } from "../src/shared/text";

const url = "https://onesheet.example/r/last-local-k3f9";

describe("YouTube description", () => {
  it("survives the round trip to YouTube and back to the page", () => {
    const idea = { description: "First paragraph.\n\nSecond paragraph.", hashtags: ["#LastLocal", "#చివరిరైలు"] };
    const uploaded = youtubeDescription(idea, url);
    expect(uploaded).toContain(url);
    expect(pageDescription(uploaded, "last-local-k3f9")).toBe(idea.description);
    expect(hashtagsIn(uploaded)).toEqual(idea.hashtags);
  });

  it("keeps hashtags that are part of a sentence", () => {
    expect(pageDescription("Made for #AnimeNight this week.\n\n#Anime #Song", "x")).toBe("Made for #AnimeNight this week.");
  });

  it("doesn't mistake web addresses with a # for hashtags", () => {
    expect(hashtagsIn("https://a.com/page#top &#39; #Real")).toEqual(["#Real"]);
  });
});

describe("cleanHashtags", () => {
  it("removes spaces, joiners, symbols and repeats", () => {
    expect(cleanHashtags(["#Night Train", "nighttrain", "ప్లాట్\u200cఫారమ్", "#", "lo-fi"])).toEqual([
      "#NightTrain",
      "#ప్లాట్ఫారమ్",
      "#lofi",
    ]);
  });
});

describe("makeSlug", () => {
  it("uses the title, then the topic for titles in other scripts", () => {
    expect(makeSlug("The Last Local's Home!", "trains", "song")).toMatch(/^the-last-locals-home-[a-z2-9]{4}$/);
    expect(makeSlug("What's New in Blender 5.3 Official Overview", "", "film")).toMatch(/^whats-new-in-blender-5-3-official-[a-z2-9]{4}$/);
    expect(makeSlug("చివరి లోకల్", "last local train", "song")).toMatch(/^last-local-train-[a-z2-9]{4}$/);
    expect(makeSlug("చివరి లోకల్", "రైలు", "film")).toMatch(/^film-[a-z2-9]{4}$/);
  });
});

describe("languageOf", () => {
  it("recognises the studio's three languages", () => {
    expect([languageOf("Last local"), languageOf("చివరి local"), languageOf("आख़िरी लोकल")]).toEqual(["en", "te", "hi"]);
  });
});

describe("guessFrom", () => {
  it.each([
    ["a song about the last train", { kind: "song" }],
    ["short film about a lost kite", { kind: "film" }],
    ["a film about an old song", { kind: "film" }],
    ["Telugu song about rain", { kind: "song", language: "Telugu" }],
    ["वर्षा पर एक गीत", { kind: "song", language: "Hindi" }],
    ["వాన గురించి సినిమా", { kind: "film", language: "Telugu" }],
    ["two brothers and a scooter", {}],
    ["filming songbirds", {}],
  ])("%s", (text, expected) => expect(guessFrom(text)).toEqual(expected));
});
