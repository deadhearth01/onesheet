import type { FeelingName } from "visi-react";
import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { guessFrom, languageOf } from "../shared/text";
import { type Idea, type Kind, type Language, LANGUAGES } from "../shared/types";
import type { Pick } from "./App";
import { api } from "./api";
import { deal, gather } from "./deck";
import type { Aside } from "./aside";
import { GuideCharacter, useGuide, useGuideState, useWideScreen } from "./guide";
import { EXAMPLES } from "./examples";
import { CopyIcon, DiceIcon, ShuffleIcon } from "./icons";
import { readMood } from "./mood";
import { readTyping } from "./typing";
import { ErrorNote, useAction } from "./ui";

interface Sense {
  feeling: FeelingName;
  line: string;
}

interface Request {
  topic: string;
  kind: Kind;
  language: Language;
}

const KINDS: { value: Kind; label: string }[] = [
  { value: "song", label: "Song" },
  { value: "film", label: "Short film" },
];
const CARD_ASIDES: Aside[] = [
  { line: "This one? Strong start.", feeling: "warm" },
  { line: "Ooh, I like this one.", feeling: "delighted" },
  { line: "Hmm, tell me more.", feeling: "curious" },
  { line: "That title sticks.", feeling: "delighted" },
  { line: "I’d tap on that.", feeling: "warm" },
  { line: "Unexpected. I’m in.", feeling: "curious" },
];

/** Holds the question, the six ideas on the table, and the titles already shown. */
export function useIdeaMaker() {
  const [topic, setTopicText] = useState("");
  // A tap beats a guess. Until someone taps, the choice follows what they type.
  const [chosen, setChosen] = useState<{ kind?: Kind; language?: Language }>({});
  const [asked, setAsked] = useState<Request | null>(null);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const seenTitles = useRef<string[]>([]);
  const stage = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLDivElement>(null);
  const caret = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const guide = useGuide();
  const [isInventing, setInventing] = useState(false);
  const { busy, error, run } = useAction();

  const guess = guessFrom(topic);
  const kind = chosen.kind ?? guess.kind ?? "song";
  const language = chosen.language ?? guess.language ?? "English";

  useLayoutEffect(() => {
    if (table.current && ideas.length > 0) deal(table.current);
  }, [ideas]);

  const setTopic = (text: string) => {
    reactToTyping(text);
    setTopicText(text);
  };

  /** The guide reads along: a bounce per key, a nod per word, and a face for words that mean something. */
  const reactToTyping = (text: string) => {
    const next = guessFrom(text);
    const nextKind = chosen.kind ? undefined : next.kind;
    const nextLanguage = chosen.language ? undefined : next.language;
    const mood = readMood(text);
    const remark = readTyping(topic, text);
    if (nextLanguage && nextLanguage !== guess.language) guide.react(nextLanguage);
    else if (nextKind && nextKind !== guess.kind) guide.react(nextKind);
    else if (remark) guide.aside(remark);
    else if (mood && mood.line !== readMood(topic)?.line) guide.aside({ ...mood, hold: 4, move: "hop" });
    else if (text.length < topic.length) guide.aside({ accent: "shake", line: "Changed your mind?" });
    else if (text.length - topic.length > 12) guide.aside({ line: "Wow, you type fast!", feeling: "startled", hold: 1.5, move: "hop" });
    else if (/\?$/.test(text)) guide.aside({ accent: "tilt", line: "Good question.", feeling: "curious" });
    else if (/\s$/.test(text)) guide.aside({ accent: "soft-nod", move: "tap" });
    else guide.aside({ move: "tap", ...(topic ? {} : { line: "I’m listening…", feeling: "curious" as const }) });
  };

  useEffect(() => {
    if (topic) guide.lookAt(caret.current, 1600);
  }, [topic, guide]);

  const isNewTopic = !isInventing && topic.trim().length >= 8 && topic.trim() !== asked?.topic && !busy;
  useEffect(() => {
    if (!isNewTopic) return;
    // A pause means a finished thought. The guide thinks about it for a second and says something real.
    const abort = new AbortController();
    const ponder = setTimeout(async () => {
      if (topic.trim().split(/\s+/).length < 3) return;
      const { sense } = await api<{ sense: Sense | null }>("/sense", {
        method: "POST",
        body: { text: topic.trim(), hour: new Date().getHours() },
        signal: abort.signal,
      }).catch(() => ({ sense: null }));
      if (sense && !abort.signal.aborted) guide.aside({ ...sense, hold: 6, accent: "tilt" });
    }, 1100);
    const nudge = setTimeout(() => {
      guide.lookAt(button.current, 1500);
      guide.aside({ line: "Ready? Hit the button!", feeling: "delighted", accent: "tilt" });
    }, 7500);
    return () => {
      abort.abort();
      clearTimeout(ponder);
      clearTimeout(nudge);
    };
  }, [topic, guide, isNewTopic]);

  const request = (next: Request, shuffle: boolean) =>
    run(async () => {
      if (!shuffle) {
        seenTitles.current = [];
        setIdeas([]);
      }
      setAsked(next);
      guide.react(shuffle ? "shuffling" : "writing");
      requestAnimationFrame(() => stage.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
      const putBack = shuffle && table.current ? gather(table.current) : undefined;
      try {
        const reply = await api<{ ideas: Idea[] }>("/ideas", {
          method: "POST",
          body: { ...next, avoid: seenTitles.current.slice(-48) },
        });
        seenTitles.current.push(...reply.ideas.map(({ title }) => title));
        setIdeas(reply.ideas);
        guide.react("ideas");
        guide.lookAt(table.current, 900);
      } catch (problem) {
        putBack?.();
        throw problem;
      }
    });

  const typeInventedTopic = async (next: { kind: Kind; language: Language }, spare: string): Promise<string> => {
    setTopicText("");
    setChosen(next);
    guide.react("surprise");
    const reply = await api<{ topic: string | null }>("/surprise", { method: "POST", body: next }).catch(() => ({ topic: null }));
    const invented = (reply.topic ?? spare).replace(/…$/, "").slice(0, 300);

    if (matchMedia("(prefers-reduced-motion: reduce)").matches) setTopicText(invented);
    else {
      // Telugu and Hindi letters are made of several characters, so type whole letters.
      let typed = "";
      for (const { segment } of new Intl.Segmenter().segment(invented)) {
        typed += segment;
        setTopicText(typed);
        guide.aside({ move: "tap" });
        await new Promise((resolve) => setTimeout(resolve, 26));
      }
    }
    guide.react("surprised");
    await new Promise((resolve) => setTimeout(resolve, 1100));
    return invented;
  };

  /** Rolls the dice: type, language and topic, typed into the box like a person would, then straight to ideas. */
  const surprise = async () => {
    const anyOf = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)] as T;
    const next = { kind: anyOf(KINDS).value, language: anyOf(LANGUAGES) };
    setInventing(true);
    let invented = "";
    try {
      invented = await typeInventedTopic(next, anyOf(EXAMPLES[next.language][next.kind]));
    } finally {
      // Whatever happens, the buttons come back.
      setInventing(false);
    }
    await request({ topic: invented, ...next }, false);
  };

  return {
    isInventing,
    surprise,
    topic,
    kind,
    language,
    asked,
    ideas,
    busy,
    error,
    stage,
    table,
    caret,
    button,
    setTopic,
    chooseKind: (next: Kind) => {
      setChosen({ ...chosen, kind: next });
      guide.react(next);
    },
    chooseLanguage: (next: Language) => {
      setChosen({ ...chosen, language: next });
      guide.react(next);
    },
    ask: () => request({ topic: topic.trim(), kind, language }, false),
    retry: () => asked && request(asked, false),
    shuffle: () => asked && request(asked, true),
  };
}

type Maker = ReturnType<typeof useIdeaMaker>;

export function AskForm({ maker }: { maker: Maker }) {
  const guide = useGuide();
  const example = useExample(maker.kind, maker.language);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    maker.ask();
  };
  return (
    <form className="ask" onSubmit={submit}>
      <label className="ask__question" htmlFor="topic">
        What are you making?
      </label>
      <div className="ask__box">
        {/* Same text in the same place, so the guide knows where the typing is. */}
        <div className="ask__mirror" aria-hidden="true">
          {maker.topic}
          <span ref={maker.caret} />
        </div>
        <textarea
          id="topic"
          name="topic"
          autoComplete="off"
          rows={2}
          required
          minLength={3}
          maxLength={300}
          readOnly={maker.isInventing}
          placeholder={maker.isInventing ? "" : example}
          value={maker.topic}
          onChange={(event) => maker.setTopic(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div className="ask__actions">
        <button
          type="button"
          className="button ask__surprise"
          disabled={maker.busy || maker.isInventing}
          onClick={maker.surprise}
          onPointerEnter={() => guide.aside({ line: "Feeling lucky? I’ll pick for you.", feeling: "curious", move: "sway" })}
        >
          <DiceIcon />
          {maker.isInventing ? "Thinking…" : "Surprise me"}
        </button>
        <button
          type="submit"
          className="button ask__go"
          ref={maker.button}
          disabled={maker.busy || maker.isInventing}
          onPointerEnter={() => guide.aside({ line: "Yes! Press it!", feeling: "delighted", move: "hop" })}
        >
          {maker.busy ? "Writing…" : "Get 6 ideas"}
        </button>
        </div>
      </div>
      <div className="ask__choices">
        <Choice legend="What it is" name="kind" options={KINDS} value={maker.kind} onChange={maker.chooseKind} />
        <Choice
          legend="Language"
          name="language"
          options={LANGUAGES.map((language) => ({ value: language, label: language }))}
          value={maker.language}
          onChange={maker.chooseLanguage}
        />
      </div>
    </form>
  );
}

/** Shows each example once, then rests on the last one. A new choice starts its own examples. */
function useExample(kind: Kind, language: Language): string {
  const examples = EXAMPLES[language][kind];
  const [shown, setShown] = useState({ examples, index: 0 });
  const index = shown.examples === examples ? shown.index : 0;
  useEffect(() => {
    if (index >= examples.length - 1) return;
    const timer = setTimeout(() => setShown({ examples, index: index + 1 }), 3200);
    return () => clearTimeout(timer);
  }, [examples, index]);
  return examples[index] ?? "";
}

interface ChoiceProps<T extends string> {
  legend: string;
  name: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

function Choice<T extends string>({ legend, name, options, value, onChange }: ChoiceProps<T>) {
  return (
    <fieldset className="choice">
      <legend className="visually-hidden">{legend}</legend>
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** The guide peeks over a cassette player for songs and a projector for films. */
export function Scene({ kind }: { kind: Kind }) {
  const { line } = useGuideState();
  return (
    <div className={`scene scene--${kind}`}>
      <GuideCharacter />
      {KINDS.map(({ value }) => (
        <img
          key={value}
          className={`scene__object scene__object--${value}${value === kind ? " is-on" : ""}`}
          src={`/art/${value}.webp`}
          alt=""
          width="900"
          height="900"
        />
      ))}
      <img className="scene__moon" src="/art/moon.webp" alt="" width="300" height="300" />
      <p className="bubble" key={line} aria-hidden="true">
        {line}
      </p>
    </div>
  );
}

export function Ideas({ maker, onPick }: { maker: Maker; onPick: (pick: Pick) => void }) {
  const { asked, ideas, busy, error, table, retry, shuffle } = maker;
  const guide = useGuide();
  const wide = useWideScreen();
  if (!asked) return null;
  const title = <h2 id="ideas-title">Pick one for your {asked.kind === "song" ? "song" : "film"}</h2>;
  return (
    <section className={`ideas${busy ? " is-writing" : ""}`} data-section="ideas" aria-busy={busy} aria-labelledby="ideas-title">
      <div className="section-head">
        {title}
        {wide && ideas.length > 0 && (
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={shuffle}
            onPointerEnter={() => guide.aside({ line: "Another round? I have more.", feeling: "curious", move: "hop" })}
          >
            <ShuffleIcon />
            {busy ? "Shuffling…" : "Shuffle"}
          </button>
        )}
      </div>
      <ErrorNote>{error}</ErrorNote>
      {error && ideas.length === 0 && (
        <div>
          <button type="button" className="button" onClick={retry}>
            Try again
          </button>
        </div>
      )}
      <div className="cards" ref={table}>
        {ideas.length > 0
          ? ideas.map((idea, index) => (
              <article
                className="idea"
                key={idea.title}
                onPointerEnter={() => guide.aside({ ...(CARD_ASIDES[index] ?? {}), move: "tap" })}
              >
                <div className="idea__text" lang={languageOf(idea.title + idea.description)}>
                  <h3>{idea.title}</h3>
                  <p className="idea__description">{idea.description}</p>
                  <p className="idea__tags">{idea.hashtags.join(" ")}</p>
                </div>
                <button
                  type="button"
                  className="idea__belt"
                  disabled={busy}
                  aria-label={`Copy "${idea.title}"`}
                  onClick={() => onPick({ idea, kind: asked.kind, topic: asked.topic })}
                >
                  <CopyIcon />
                  Copy
                </button>
              </article>
            ))
          : null}
      </div>
    </section>
  );
}
