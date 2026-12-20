import { describe, expect, it } from "vitest";
import { readMood } from "../src/app/mood";

describe("readMood", () => {
  it.each([
    ["a song about a lonely lighthouse", "curious"],
    ["a lighthouse keeper who is lonely", "deflated"],
    ["ghosts in the station at night", "calm"],
    ["వాన లో ఒక ప్రేమ కథ", "warm"],
    ["बारिश में एक भूत", "startled"],
  ])("follows the latest telling word: %s", (text, feeling) => expect(readMood(text)?.feeling).toBe(feeling));

  it("stays quiet when nothing stands out, or a word only looks similar", () => {
    expect(readMood("two people at a table")).toBeNull();
    expect(readMood("category warranty")).toBeNull();
  });
});
