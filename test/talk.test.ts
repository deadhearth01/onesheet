import { describe, expect, it } from "vitest";
import { aboutRelease, aboutSection, stepsOf } from "../src/app/talk";
import type { Release } from "../src/shared/types";

const channel = { id: "UC", title: "Moon" };
const telegram = { id: -1, title: "Studio" };
const release = (change: Partial<Release> = {}) =>
  ({ title: "The Red Scarf", kind: "film", status: "waiting", candidate: null, video: null, telegramState: "none", ...change }) as Release;

describe("aboutRelease", () => {
  it("explains where a release stands in one sentence", () => {
    expect(aboutRelease(release(), { channel, telegram }).line).toBe("“The Red Scarf” is waiting for its upload. I’m watching for it.");
    expect(aboutRelease(release(), { channel: null, telegram }).line).toContain("channel link");
    expect(aboutRelease(release({ status: "live", telegramState: "sent" }), null).line).toContain("live and posted");
    expect(aboutRelease(release({ status: "live", telegramState: "failed" }), null).line).toContain("didn’t go through");
  });

  it("shortens long titles without cutting a Telugu letter in half", () => {
    expect(aboutRelease(release({ title: "చ".repeat(50), status: "live" }), null).line).toContain(`${"చ".repeat(29)}…”`);
  });
});

describe("stepsOf", () => {
  const states = (change: Partial<Release>, group = true) =>
    stepsOf(release(change), { channel, telegram: group ? telegram : null }).map(({ state }) => state);

  it("marks exactly one step as the current one until everything is done", () => {
    expect(states({})).toEqual(["done", "now", "next", "next"]);
    expect(states({ status: "live" })).toEqual(["done", "done", "done", "now"]);
    expect(states({ status: "live", telegramState: "sent" })).toEqual(["done", "done", "done", "done"]);
  });

  it("says what to do about a missing Telegram group", () => {
    expect(stepsOf(release(), { channel, telegram: null })[3]?.talk.line).toContain("Pick one in Settings");
  });
});

describe("aboutSection", () => {
  it("sums up the releases in view", () => {
    expect(aboutSection("releases", [], true).line).toContain("Nothing here yet");
    expect(aboutSection("releases", [release(), release()], true).line).toBe("Your releases: 2 are waiting for an upload.");
    expect(aboutSection("releases", [release(), release({ status: "live" })], true).line).toBe(
      "Your releases: 1 live, and 1 is waiting for an upload.",
    );
    expect(aboutSection("releases", [release({ status: "live" })], false).line).toBe("One release, and it’s live!");
  });
});
