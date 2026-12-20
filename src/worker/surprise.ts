import { z } from "zod";
import { languageOf } from "../shared/text";
import { type Kind, type Language, LANGUAGES } from "../shared/types";
import type { Bindings } from "./env";
import { askGemma } from "./gemma";

/** Invents a topic for people who don't have one. Random ingredients keep it from repeating itself. */
export const surpriseRequest = z.object({ kind: z.enum(["song", "film"]), language: z.enum(LANGUAGES) });

const PLACES = ["a railway platform", "a rooftop", "a tea stall", "a lighthouse", "a night bus", "an old cinema", "a paddy field", "a hostel room", "a ferry", "a closed school", "a satellite", "a beach in winter", "a tailor's shop", "a flooded street", "a hill station"];
const THINGS = ["a lost umbrella", "a broken radio", "an unsent letter", "a red kite", "a borrowed jacket", "a street dog", "a robot", "an old scooter", "a missed call", "a wedding band", "a mango tree", "a torn photograph", "a paper boat", "a wrong number", "a cassette tape"];
const MOMENTS = ["the last day of summer", "the first rain", "a power cut", "just before sunrise", "a festival night", "the day after goodbye", "exam week", "a long wait", "a full moon", "a secret promise", "a homecoming", "an unexpected dance"];

const pick = (from: string[]) => from[crypto.getRandomValues(new Uint32Array(1))[0]! % from.length];

const EXAMPLES: Record<Language, Record<Kind, string[]>> = {
  English: {
    song: ["A song about a red kite that never came back", "A dance song for the night the power went out"],
    film: ["A short film about a tailor who finds an unsent letter", "A short film about a robot waiting for the last ferry"],
  },
  Telugu: {
    song: ["తిరిగి రాని గాలిపటం గురించి ఒక పాట", "కరెంటు పోయిన రాత్రి గురించి ఒక పాట"],
    film: ["తాత పాత రేడియో గురించి ఒక షార్ట్ ఫిల్మ్", "చివరి పడవ కోసం ఎదురుచూసే రోబో గురించి ఒక షార్ట్ ఫిల్మ్"],
  },
  Hindi: {
    song: ["लौटकर न आई लाल पतंग पर एक गाना", "बिजली गुल होने वाली रात पर एक गाना"],
    film: ["दादाजी के पुराने रेडियो पर एक शॉर्ट फ़िल्म", "आख़िरी नाव का इंतज़ार करते रोबोट पर एक शॉर्ट फ़िल्म"],
  },
};
const SCRIPT: Record<Language, "en" | "te" | "hi"> = { English: "en", Telugu: "te", Hindi: "hi" };

export async function inventTopic(env: Bindings, { kind, language }: z.infer<typeof surpriseRequest>): Promise<string> {
  const what = kind === "song" ? "song" : "short film";
  // Small models slip into English or explain themselves now and then, so check the answer and try once more.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const reply = await askGemma(env, {
      system: [
        `You invent ideas for a ${what}. Answer with one idea only: a single short phrase in ${language}, at most 14 words.`,
        `Sound exactly like these:\n${EXAMPLES[language][kind].join("\n")}`,
        "No explanation, no title, no quotation marks, no emoji, nothing cruel.",
      ].join("\n"),
      user: `Build one small human story from these: ${pick(PLACES)}, ${pick(THINGS)}, ${pick(MOMENTS)}. You may leave one out.`,
      maxTokens: 90,
      temperature: 0.9,
    });
    const topic = (reply.trim().split("\n")[0] ?? "").replace(/["“”*]/g, "").replace(/\s+/g, " ").replace(/[.।]+$/, "").trim();
    if (topic.length >= 10 && topic.length <= 200 && languageOf(topic) === SCRIPT[language]) return topic;
  }
  throw new Error(`no usable ${language} topic`);
}
