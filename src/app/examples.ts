import type { Kind, Language } from "../shared/types";

/** Example topics for the empty box, matching the chosen type and language. */
export const EXAMPLES: Record<Language, Record<Kind, string[]>> = {
  English: {
    song: [
      "A song about the last train home…",
      "A love song for someone far away…",
      "A dance song for a monsoon wedding…",
      "A lullaby about the moon…",
    ],
    film: [
      "A short film about a love story on a night bus…",
      "A horror story in an empty cinema…",
      "Two brothers fixing an old scooter before the rain…",
      "A robot who wants to learn to sing…",
    ],
  },
  Telugu: {
    song: ["చివరి రైలు ప్రయాణం గురించి పాట…", "దూరంగా ఉన్న ప్రేమ కోసం ఒక పాట…", "వాన రాత్రి గురించి పాట…", "చందమామ మీద జోలపాట…"],
    film: ["రాత్రి బస్సులో ఒక ప్రేమ కథ…", "పాత సినిమా హాల్లో దెయ్యం కథ…", "వాన ముందు స్కూటర్ బాగుచేసే అన్నదమ్ములు…", "పాడాలనుకునే రోబో కథ…"],
  },
  Hindi: {
    song: ["आख़िरी ट्रेन के सफ़र पर एक गाना…", "दूर बैठे प्यार के लिए एक गीत…", "बारिश की रात पर एक गाना…", "चाँद पर एक लोरी…"],
    film: ["रात की बस में एक प्रेम कहानी…", "ख़ाली सिनेमा हॉल में एक भूत की कहानी…", "बारिश से पहले स्कूटर ठीक करते दो भाई…", "एक रोबोट जो गाना सीखना चाहता है…"],
  },
};
