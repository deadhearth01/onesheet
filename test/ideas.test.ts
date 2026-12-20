import { describe, expect, it } from "vitest";
import { buildMessages, freeModel, readIdeas } from "../src/worker/ideas";

describe("readIdeas", () => {
  it("accepts JSON wrapped in a code fence and makes it safe for YouTube", () => {
    const reply = '```json\n{"ideas":[{"title":"  <Rain>  song ","description":"a\\n\\nb","hashtags":["Lo Fi","#rain"]}]}\n```';
    expect(readIdeas(reply)).toEqual([{ title: "Rain song", description: "a\n\nb", hashtags: ["#LoFi", "#rain"] }]);
  });

  it("drops ideas with missing parts and cuts long titles", () => {
    const ideas = [
      { title: "", description: "x", hashtags: ["#a"] },
      { title: "x".repeat(140), description: "y", hashtags: ["#a"] },
    ];
    const [idea, ...rest] = readIdeas(JSON.stringify({ ideas }));
    expect(rest).toHaveLength(0);
    expect(idea?.title).toHaveLength(100);
  });

  it("throws when the reply isn't JSON", () => expect(() => readIdeas("Sorry, no.")).toThrow());
});

describe("freeModel", () => {
  it("never returns a name that could be billed", () => {
    expect(freeModel("claude-opus-5.5")).toBe("claude-opus-5.5:free");
    expect(freeModel("gpt-6-luna:free")).toBe("gpt-6-luna:free");
    expect(freeModel(undefined)).toBe("gpt-6-luna:free");
    expect(freeModel("  ")).toBe("gpt-6-luna:free");
  });
});

describe("buildMessages", () => {
  it("tells the writer which titles to avoid", () => {
    const [, user] = buildMessages({ topic: "rain", kind: "song", language: "Telugu", avoid: ["Old title"] });
    expect(user?.content).toContain("- Old title");
    expect(user?.content).toContain("Telugu script");
  });
});
