import type { FeelingName } from "visi-react";

export interface Mood {
  feeling: FeelingName;
  line: string;
}

/** What the guide makes of the words people type, in the studio's three languages. */
const MOODS: (Mood & { words: RegExp })[] = [
  {
    feeling: "deflated",
    line: "Oh… that’s a sad one.",
    words: /\b(?:sad\w*|lonely|alone|lost|goodbye|farewell|tears?|cry\w*|grief|death|dies|heartbreak|broken|miss(?:ing)? (?:you|her|him))\b|ఒంటరి|వీడ్కోలు|కన్నీ|బాధ|విరహ|अकेल|अलविदा|आँसू|आंसू|दर्द|जुदाई/giu,
  },
  {
    feeling: "warm",
    line: "Aww. There’s love in this.",
    words: /\b(?:lov(?:e[sd]?|ers?|ing)|romance|kiss|heart|mother|mom|father|dad|family|friends?|friendship|home)\b|ప్రేమ|అమ్మ|నాన్న|స్నేహ|ఇల్లు|प्यार|इश्क|मोहब्बत|माँ|मां|दोस्त|घर/giu,
  },
  {
    feeling: "delighted",
    line: "I’m dancing already!",
    words: /\b(?:happy|joy|danc\w*|party|festival|wedding|celebrat\w*|summer|fun|laugh\w*|funny|comedy)\b|సంతోష|డాన్స్|నృత్య|పండుగ|పెళ్లి|నవ్వు|खुश|नाच|त्योहार|शादी|हँसी/giu,
  },
  {
    feeling: "startled",
    line: "Eek! Is it scary?",
    words: /\b(?:ghosts?|haunted|horror|scary|monsters?|demons?|nightmares?|killer|murder|zombies?)\b|దెయ్యం|భయం|హంతక|भूत|डर|राक्षस|क़ातिल/giu,
  },
  {
    feeling: "angry",
    line: "Ooh, a fight! Who wins?",
    words: /\b(?:fights?|fighter|war|battle|revenge|rage|angry|rebel\w*|enemy|villain|sword)\b|యుద్ధ|పగ|కోపం|పోరాట|लड़ाई|युद्ध|बदला|गुस्सा/giu,
  },
  {
    feeling: "calm",
    line: "Moonlight. My favourite.",
    words: /\b(?:moon\w*|night\w*|stars?|dreams?|sleep\w*|lullaby|quiet|silence|ocean|sea)\b|చంద్ర|రాత్రి|నక్షత్ర|కల|నిశ్శబ్ద|సముద్ర|चाँद|चांद|रात|सितार|सपन|ख़ामोश|समंदर/giu,
  },
  {
    feeling: "docile",
    line: "Rain makes everything better.",
    words: /\b(?:rain\w*|monsoon|clouds?|storm|umbrella|winter|snow)\b|వాన|వర్ష|మేఘ|बारिश|बरसात|मानसून|बादल/giu,
  },
  {
    feeling: "curious",
    line: "All aboard! Where to?",
    words: /\b(?:trains?|journey|travel\w*|roads?|station|bus|scooter|bike|flight|lighthouse|adventure)\b|రైలు|ప్రయాణ|దారి|స్టేషన్|ट्रेन|रेल|सफ़र|सफर|स्कूटर|रास्त/giu,
  },
  {
    feeling: "delighted",
    line: "Please let them be the hero.",
    words: /\b(?:dogs?|puppy|cats?|kitten|birds?|elephant|robots?|dragons?)\b|కుక్క|పిల్లి|పక్షి|ఏనుగు|కుక్కపిల్ల|कुत्ता|बिल्ली|पंछी|हाथी/giu,
  },
  {
    feeling: "delighted",
    line: "Anime? Say no more.",
    words: /\b(?:anime|manga|ninja|samurai|mecha)\b|అనిమే|एनीमे/giu,
  },
];

/** The latest telling word wins, because that's the one just typed. */
export function readMood(text: string): Mood | null {
  let found: Mood | null = null;
  let latest = -1;
  for (const { words, feeling, line } of MOODS) {
    for (const match of text.matchAll(words)) {
      if (match.index > latest) {
        latest = match.index;
        found = { feeling, line };
      }
    }
  }
  return found;
}
