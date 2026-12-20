import { describe, expect, it } from "vitest";
import { findMatch, mentionsPage, titleSimilarity } from "../src/worker/match";
import type { Upload } from "../src/worker/youtube";

const release = { slug: "last-local-k3f9", title: "The Last Local Home", createdAt: "2026-12-20T14:00:00Z" };
const upload = (change: Partial<Upload>): Upload => ({
  id: "aaaaaaaaaaa",
  title: "Something else",
  description: "",
  publishedAt: "2026-12-20T15:00:00Z",
  isShort: false,
  ...change,
});

describe("findMatch", () => {
  it("trusts the page link, even when the title changed and the date is old", () => {
    const match = findMatch(release, [
      upload({ id: "bbbbbbbbbbb", title: release.title }),
      upload({ description: "Hi https://x.dev/r/last-local-k3f9\n#a", publishedAt: "2026-12-01T00:00:00Z" }),
    ]);
    expect(match).toMatchObject({ by: "link", upload: { id: "aaaaaaaaaaa" } });
  });

  it("only suggests a similar title, and only for uploads made after the release", () => {
    expect(findMatch(release, [upload({ title: "The last local home (official)" })])?.by).toBe("title");
    expect(findMatch(release, [upload({ title: release.title, publishedAt: "2026-12-20T13:00:00Z" })])).toBeNull();
  });

  it("skips unrelated uploads and ones already used or rejected", () => {
    expect(findMatch(release, [upload({})])).toBeNull();
    expect(findMatch(release, [upload({ title: release.title })], new Set(["aaaaaaaaaaa"]))).toBeNull();
  });
});

describe("mentionsPage", () => {
  it("doesn't confuse a release with one whose address starts the same", () => {
    expect(mentionsPage("https://x.dev/r/last-local-k3f9-b", "last-local-k3f9")).toBe(false);
    expect(mentionsPage("https://x.dev/r/last-local-k3f9.", "last-local-k3f9")).toBe(true);
  });
});

describe("titleSimilarity", () => {
  it("works in Telugu and Hindi", () => {
    expect(titleSimilarity("చివరి లోకల్‌లో ఇంటిదారి", "చివరి లోకల్‌లో ఇంటిదారి | Song")).toBeGreaterThan(0.6);
    expect(titleSimilarity("आख़िरी लोकल", "पहली बारिश")).toBe(0);
  });
});
