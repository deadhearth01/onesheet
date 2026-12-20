import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { guessFrom, languageOf } from "../shared/text";
import { type Idea, type Kind, type Language, LANGUAGES } from "../shared/types";
import type { Pick } from "./App";
import { api } from "./api";
import { deal, gather } from "./deck";
import type { Aside } from "./aside";
import { GuideCharacter, GuideHeading, useGuide, useGuideState, useWideScreen } from "./guide";
import { EXAMPLES } from "./examples";
import { CopyIcon, ShuffleIcon } from "./icons";
import { readMood } from "./mood";
import { ErrorNote, useAction } from "./ui";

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
const EMPTY_CARDS = [0, 1, 2, 3, 4, 5];

/** Holds the question, the six ideas on the table, and the titles already shown. */
export function useIdeaMaker() {
  const [topic, setTopicText] = useState("");
  // A tap beats a guess. Until someone taps, the choice follows what they type.
  const [chosen, setChosen] = useState<{ kind?: Kind; language?: Language }>({});
  const [asked, setAsked] = useState<Request | null>(null);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const seenTitles = useRef<string[]>([]);
  const section = useRef<HTMLElement>(null);
  const table = useRef<HTMLDivElement>(null);
  const caret = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const guide = useGuide();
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
    if (nextLanguage && nextLanguage !== guess.language) guide.react(nextLanguage);
    else if (nextKind && nextKind !== guess.kind) guide.react(nextKind);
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

  const isNewTopic = topic.trim().length >= 8 && topic.trim() !== asked?.topic && !busy;
  useEffect(() => {
    if (!isNewTopic) return;
    const nudge = setTimeout(() => {
      guide.lookAt(button.current, 1500);
      guide.aside({ line: "Ready? Hit the button!", feeling: "delighted", accent: "tilt" });
    }, 2600);
    return () => clearTimeout(nudge);
  }, [topic, guide, isNewTopic]);

  const request = (next: Request, shuffle: boolean) =>
    run(async () => {
      if (!shuffle) {
        seenTitles.current = [];
        setIdeas([]);
      }
      setAsked(next);
      guide.react(shuffle ? "shuffling" : "writing");
      requestAnimationFrame(() => section.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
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

  return {
    topic,
    kind,
    language,
    asked,
    ideas,
    busy,
    error,
    section,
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
          placeholder={example}
          value={maker.topic}
          onChange={(event) => maker.setTopic(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button
          type="submit"
          className="button ask__go"
          ref={maker.button}
          disabled={maker.busy}
          onPointerEnter={() => guide.aside({ line: "Yes! Press it!", feeling: "delighted", move: "hop" })}
        >
          {maker.busy ? "Writing…" : "Get 6 ideas"}
        </button>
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
  const { asked, ideas, busy, error, section, table, retry, shuffle } = maker;
  const guide = useGuide();
  const wide = useWideScreen();
  if (!asked) return null;
  const title = <h2 id="ideas-title">Pick one for your {asked.kind === "song" ? "song" : "film"}</h2>;
  return (
    <section className="ideas" data-section="ideas" ref={section} aria-busy={busy} aria-labelledby="ideas-title">
      {!wide && title}
      <div className="section-head section-head--sticky">
        {wide ? title : <GuideHeading />}
        {ideas.length > 0 && (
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
          : busy &&
            EMPTY_CARDS.map((index) => (
              <div className="idea idea--empty" key={index} aria-hidden="true">
                <div className="idea__text" />
                <div className="idea__belt" />
              </div>
            ))}
      </div>
    </section>
  );
}
