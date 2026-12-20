import type { Release, StudioSettings } from "../shared/types";
import type { Aside } from "./aside";

/** Plain sentences the guide says about a release, its steps, and the part of the page in view. */

type Known = Pick<Release, "title" | "kind" | "status" | "candidate" | "telegramState" | "video">;
type Setup = Pick<StudioSettings, "channel" | "telegram"> | null;

export type StepState = "done" | "now" | "next";
export interface Step {
  label: string;
  state: StepState;
  talk: Aside;
}

function name(title: string): string {
  const letters = [...title];
  return `“${letters.length > 30 ? `${letters.slice(0, 29).join("").trimEnd()}…` : title}”`;
}

const kindOf = ({ kind }: Known) => (kind === "song" ? "song" : "film");

/** What to say when someone points at a release. */
export function aboutRelease(release: Known, setup: Setup): Aside {
  const title = name(release.title);
  if (release.status === "review") {
    return { line: `Is this upload ${title}? Tell me yes or no.`, feeling: "unsure", hold: 4, accent: "tilt" };
  }
  if (release.status === "waiting") {
    return setup?.channel
      ? { line: `${title} is waiting for its upload. I’m watching for it.`, feeling: "curious", hold: 4, accent: "tilt" }
      : { line: `${title} is ready, but I need your channel link to watch for it.`, feeling: "unsure", hold: 4 };
  }
  if (release.telegramState === "failed") {
    return { line: `${title} is live, but the Telegram post didn’t go through.`, feeling: "unsure", hold: 4 };
  }
  if (release.telegramState === "sent") {
    return { line: `${title} is live and posted. All done!`, feeling: "delighted", hold: 4, move: "hop" };
  }
  return { line: `${title} is live. Go watch the ${kindOf(release)}!`, feeling: "delighted", hold: 4, move: "hop" };
}

/** The four steps of a release, with what to say about each. */
export function stepsOf(release: Known, setup: Setup): Step[] {
  const title = name(release.title);
  const live = release.status === "live";
  const posted = release.telegramState === "sent";
  const group = setup?.telegram?.title;
  const done: boolean[] = [true, live, live, posted];
  const now = done.indexOf(false);
  const stateOf = (index: number): StepState => (done[index] ? "done" : index === now ? "now" : "next");

  const telegramTalk = (): Aside => {
    if (posted) return { line: group ? `I posted it in ${name(group)}.` : "I posted it in Telegram.", feeling: "delighted" };
    if (!group) return { line: "No Telegram group yet. Pick one in Settings and I’ll post there.", feeling: "curious" };
    if (release.telegramState === "failed") return { line: "The post didn’t go through. Try it again below.", feeling: "unsure" };
    return live
      ? { line: `Want me to post it in ${name(group)}? Use the link below.`, feeling: "curious" }
      : { line: `Once the page is live, I’ll post it in ${name(group)}.`, feeling: "warm" };
  };

  return [
    {
      label: "Text ready",
      state: stateOf(0),
      talk: { line: `The text for ${title} is ready. Copy it any time.`, feeling: "warm" },
    },
    {
      label: live ? "Uploaded" : release.status === "review" ? "Is this it?" : "Waiting for upload",
      state: stateOf(1),
      talk: live
        ? { line: "I found the upload on YouTube. Good job!", feeling: "delighted" }
        : release.status === "review"
          ? { line: "I found something close. Is it the right one?", feeling: "unsure" }
          : { line: "This one’s waiting for the upload. Post it on YouTube and I’ll spot it.", feeling: "curious" },
    },
    {
      label: live ? "Page live" : "Page",
      state: stateOf(2),
      talk: live
        ? { line: "The page is live. Have a look!", feeling: "delighted" }
        : { line: "The page opens by itself when the video is up.", feeling: "calm" },
    },
    {
      label: posted ? "Posted" : group ? "Telegram" : "Telegram: no group",
      state: stateOf(3),
      talk: telegramTalk(),
    },
  ];
}

export type Section = "ask" | "ideas" | "releases";

/** What to say when a section scrolls into view. */
export function aboutSection(section: Section, releases: Known[], unlocked: boolean): Aside {
  if (section === "ask") return { line: "Back up here! Got another idea?", feeling: "warm", move: "hop" };
  if (section === "ideas") return { line: "Your 6 ideas. Which one feels right?", feeling: "curious", move: "sway" };

  const waiting = releases.filter(({ status }) => status === "waiting").length;
  const unsure = releases.filter(({ status }) => status === "review").length;
  const live = releases.length - waiting - unsure;
  if (releases.length === 0) {
    return unlocked
      ? { line: "Nothing here yet. Copy an idea to start one.", feeling: "calm", move: "sway" }
      : { line: "Release pages will show up here.", feeling: "calm", move: "sway" };
  }
  if (unsure > 0) return { line: "I found an upload. Is it the right one?", feeling: "unsure", move: "hop" };
  const uploads = `${waiting} ${waiting === 1 ? "is" : "are"} waiting for an upload`;
  if (waiting > 0) {
    return { line: live > 0 ? `Your releases: ${live} live, and ${uploads}.` : `Your releases: ${uploads}.`, feeling: "curious", move: "sway" };
  }
  return { line: live === 1 ? "One release, and it’s live!" : `All ${live} releases are live!`, feeling: "delighted", move: "hop" };
}
