import {
  type ComponentType,
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { FeelingName, VisiStore } from "visi-react";
import type { Aside, Move } from "./aside";
import { Body, Glide } from "./motion";
import type { Section } from "./talk";

/** Steps in the job. Each one has a fixed face and line, and screen readers hear the important ones. */
export type Moment =
  | "hello"
  | "song"
  | "film"
  | "English"
  | "Telugu"
  | "Hindi"
  | "writing"
  | "ideas"
  | "shuffling"
  | "picked"
  | "saved"
  | "checking"
  | "nothing-yet"
  | "needs-channel"
  | "live"
  | "posted"
  | "problem";

interface Reaction {
  line: string;
  feeling: FeelingName;
  hold: number;
  activity: "idle" | "listen" | "work";
  move?: Move;
  announce?: boolean;
}

const REACTIONS: Record<Moment, Reaction> = {
  hello: { line: "Hi! Tell me what you’re making.", feeling: "delighted", hold: 2, activity: "idle", move: "hop" },
  song: { line: "A song! Turn it up.", feeling: "delighted", hold: 2, activity: "listen", move: "hop" },
  film: { line: "A film! Lights down.", feeling: "curious", hold: 2.5, activity: "listen", move: "bow" },
  English: { line: "English it is!", feeling: "warm", hold: 2.5, activity: "listen", move: "sway" },
  Telugu: { line: "నమస్కారం! Telugu it is.", feeling: "delighted", hold: 3, activity: "listen", move: "bow" },
  Hindi: { line: "नमस्ते! Hindi it is.", feeling: "warm", hold: 3, activity: "listen", move: "bow" },
  writing: { line: "Writing 6 ideas. Give me 10 seconds.", feeling: "curious", hold: 60, activity: "work", announce: true },
  ideas: { line: "Ta-da! Copy one, or shuffle.", feeling: "delighted", hold: 3, activity: "idle", move: "hop", announce: true },
  shuffling: { line: "Shuffling. 6 new ones coming.", feeling: "curious", hold: 60, activity: "work", announce: true },
  picked: { line: "Nice pick. Change anything you like.", feeling: "warm", hold: 4, activity: "listen", move: "hop" },
  saved: {
    line: "Title copied, good to go! Paste it in YouTube, then the description. I’ll keep checking for your post.",
    feeling: "delighted",
    hold: 6,
    activity: "idle",
    move: "hop",
    announce: true,
  },
  "needs-channel": {
    line: "Title copied! One more thing: add your YouTube channel so I can watch it.",
    feeling: "curious",
    hold: 6,
    activity: "idle",
    move: "bow",
    announce: true,
  },
  checking: { line: "Looking at your channel…", feeling: "curious", hold: 20, activity: "work", announce: true },
  "nothing-yet": { line: "Not there yet. I’ll keep watching.", feeling: "calm", hold: 4, activity: "idle", announce: true },
  live: { line: "Found it! Your page is live!", feeling: "delighted", hold: 10, activity: "idle", move: "hop", announce: true },
  posted: { line: "And it’s posted in Telegram. We did it!", feeling: "delighted", hold: 10, activity: "idle", move: "wobble", announce: true },
  problem: { line: "Hmm, that didn’t work.", feeling: "unsure", hold: 5, activity: "idle", move: "wobble" },
};

interface Point {
  x: number;
  y: number;
}

/** Everything the character knows, kept outside React so cursor moves never re-render the page. */
class GuideMind {
  visi: VisiStore | null = null;
  attention: Point | null = null;
  private busy = false;
  private spokeAt = 0;
  private heldUntil = 0;
  private followers = new Set<() => void>();
  private movers = new Set<(move: Move) => void>();
  private setLine: (line: string, announce: boolean) => void = () => undefined;

  connect(setLine: (line: string, announce: boolean) => void): void {
    this.setLine = setLine;
  }

  react = (moment: Moment): void => {
    const { line, feeling, hold, activity, move, announce = false } = REACTIONS[moment];
    this.busy = activity === "work";
    this.spokeAt = performance.now();
    this.setLine(line, announce);
    if (activity === "work") this.visi?.work();
    else if (activity === "listen") this.visi?.listen();
    else this.visi?.idle();
    this.visi?.feel(feeling, { hold, over: 0.55 });
    if (move) this.move(move);
  };

  aside = ({ line, feeling, hold = 2.5, accent, move }: Aside): void => {
    // Don't chatter over real work.
    if (this.busy) return;
    if (line) {
      this.spokeAt = performance.now();
      this.setLine(line, false);
    }
    if (feeling) this.visi?.feel(feeling, { hold, over: 0.5 });
    if (accent) {
      this.visi?.listen();
      this.visi?.accent(accent);
    }
    if (move) this.move(move);
  };

  /** Small talk for quiet moments. It never interrupts something said in the last few seconds. */
  chat = (aside: Aside): void => {
    if (performance.now() - this.spokeAt > 6500) this.aside(aside);
  };

  /** Looks at a spot. With a hold, the cursor can't steal the gaze back until it ends. */
  look = (point: Point, holdMs = 0): void => {
    const now = performance.now();
    if (holdMs === 0 && now < this.heldUntil) return;
    this.heldUntil = now + holdMs;
    this.attention = point;
    for (const follow of this.followers) follow();
  };

  lookAt = (element: Element | null, holdMs: number): void => {
    if (!element) return;
    const box = element.getBoundingClientRect();
    this.look({ x: box.left + box.width / 2, y: box.top + box.height / 2 }, holdMs);
  };

  onLook(follow: () => void): () => void {
    this.followers.add(follow);
    return () => void this.followers.delete(follow);
  }

  onMove(act: (move: Move) => void): () => void {
    this.movers.add(act);
    return () => void this.movers.delete(act);
  }

  private move(move: Move): void {
    for (const act of this.movers) act(move);
  }
}

type VisiView = ComponentType<{ visi: VisiStore; target?: RefObject<HTMLElement | null>; framing?: "bust" | "face" }>;
interface GuideState {
  line: string;
  puppet: { visi: VisiStore; Visi: VisiView } | null;
}

const MindContext = createContext(new GuideMind());
const StateContext = createContext<GuideState>({ line: "", puppet: null });
export const useGuide = () => useContext(MindContext);
export const useGuideState = () => useContext(StateContext);

export function GuideProvider({ children }: { children: ReactNode }) {
  const [mind] = useState(() => new GuideMind());
  const [puppet, setPuppet] = useState<GuideState["puppet"]>(null);
  const [line, setLine] = useState(REACTIONS.hello.line);
  const [news, setNews] = useState("");

  useEffect(() => {
    mind.connect((next, announce) => {
      setLine(next);
      if (announce) setNews(next);
    });
    // The character is a bonus. It loads after the page, and the page works the same without it.
    let cancelled = false;
    import("visi-react")
      .then(({ createVisi, Visi }) => {
        if (cancelled) return;
        const visi = createVisi({ head: "big", body: "mountain", restingMood: "warm", spikiness: 0.3, followPointer: false });
        mind.visi = visi;
        setPuppet({ visi, Visi });
        mind.react("hello");
      })
      .catch(() => undefined);
    const stopSenses = followCursor(mind);
    return () => {
      cancelled = true;
      stopSenses();
    };
  }, [mind]);

  const state = useMemo(() => ({ line, puppet }), [line, puppet]);
  return (
    <MindContext value={mind}>
      <StateContext value={state}>
        {children}
        <p className="visually-hidden" role="status">
          {news}
        </p>
      </StateContext>
    </MindContext>
  );
}

const DIZZY_TURNS = 7;
const BORED_AFTER_MS = 30_000;

/** Eyes on the cursor, plus two small jokes: shaking the mouse makes it dizzy, and doing nothing bores it. */
function followCursor(mind: GuideMind): () => void {
  let frame = 0;
  let last: Point | null = null;
  let direction = 0;
  let turns: number[] = [];
  let dizzyUntil = 0;
  let bored = false;
  let boredTimer = 0;

  const wake = () => {
    if (bored) mind.aside({ line: "There you are!", feeling: "delighted", move: "hop" });
    bored = false;
    clearTimeout(boredTimer);
    boredTimer = window.setTimeout(() => {
      bored = true;
      mind.aside({ line: "Still there? I’ll wait.", feeling: "docile", hold: 600 });
    }, BORED_AFTER_MS);
  };

  const onMove = (event: PointerEvent) => {
    wake();
    const point = { x: event.clientX, y: event.clientY };
    const step = point.x - (last?.x ?? point.x);
    if (Math.abs(step) > 18 && Math.sign(step) !== direction) {
      const now = performance.now();
      direction = Math.sign(step);
      turns = [...turns.filter((at) => now - at < 900), now];
      if (turns.length >= DIZZY_TURNS && now > dizzyUntil) {
        dizzyUntil = now + 8000;
        mind.aside({ line: "Whoa, I’m getting dizzy!", feeling: "startled", hold: 2, move: "wobble" });
      }
    }
    last = point;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => mind.look(point));
  };

  // Any field someone opens or edits gets its full attention. The topic box does its own, finer tracking.
  const onField = (event: Event) => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) || field.id === "topic") return;
    if (field.type === "radio") return;
    mind.lookAt(field, 1400);
    mind.aside(event.type === "input" ? { move: "tap" } : { accent: "tilt" });
  };

  // Without a mouse, scrolling is the best sign of where someone is looking.
  const onScroll = () => {
    if (matchMedia("(hover: none)").matches) mind.look({ x: innerWidth / 2, y: innerHeight * 0.65 });
  };

  document.addEventListener("focusin", onField);
  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("input", onField);
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerdown", onMove, { passive: true });
  window.addEventListener("keydown", wake);
  wake();
  return () => {
    document.removeEventListener("focusin", onField);
    window.removeEventListener("scroll", onScroll);
    document.removeEventListener("input", onField);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerdown", onMove);
    window.removeEventListener("keydown", wake);
    clearTimeout(boredTimer);
    cancelAnimationFrame(frame);
  };
}

/** Draws the character. It fills the element's box and has no background of its own. */
export function GuideFigure({ className = "" }: { className?: string }) {
  const mind = useGuide();
  const { puppet } = useGuideState();
  const box = useRef<HTMLDivElement>(null);
  const figure = useRef<HTMLDivElement>(null);
  const gaze = useRef<HTMLElement>(null);

  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const body = new Body((transform) => {
      if (figure.current) figure.current.style.transform = transform;
    });
    const follow = () => {
      const frame = box.current?.getBoundingClientRect();
      if (!frame?.width || !gaze.current || !mind.attention) return;
      // The character looks at this hidden dot. Distances shrink to its own scale, so far away still means a gentle turn.
      const clamp = (value: number) => Math.max(-1, Math.min(1, value));
      const x = clamp((mind.attention.x - frame.left - frame.width / 2) / (innerWidth * 0.5));
      const y = clamp((mind.attention.y - frame.top - frame.height / 2) / (innerHeight * 0.6));
      gaze.current.style.transform = `translate(${x * frame.width * 0.5}px, ${y * frame.height * 0.5}px)`;
      if (!still.matches) body.leanTo(x);
    };
    const stopLooking = mind.onLook(follow);
    const stopMoving = mind.onMove((move) => {
      if (!still.matches) body.move(move);
    });
    return () => {
      stopLooking();
      stopMoving();
      body.stop();
    };
  }, [mind]);

  return (
    <div className={`guide ${className}`} ref={box} aria-hidden="true">
      <i className="guide__gaze" ref={gaze} />
      <div className="guide__body" ref={figure}>
        {puppet && <puppet.Visi visi={puppet.visi} target={gaze} />}
      </div>
    </div>
  );
}

const POKES: Aside[] = [
  { line: "Hey, that tickles!", feeling: "startled", hold: 0.8, move: "hop" },
  { line: "Hehe. Again!", feeling: "delighted", hold: 2, move: "wobble" },
  { line: "Okay, okay. Back to work!", feeling: "disdainful", hold: 2, move: "wobble" },
];

/** The full character. Poking it is a real button, so it works from the keyboard too. */
export function GuideCharacter() {
  const mind = useGuide();
  const pokes = useRef(0);
  return (
    <button
      type="button"
      className="scene__guide"
      aria-label="Poke the guide"
      onClick={() => {
        mind.aside(POKES[pokes.current % POKES.length] ?? {});
        pokes.current += 1;
      }}
    >
      <GuideFigure className="guide--full" />
    </button>
  );
}

const WIDE = "(min-width: 72rem)";

export function useWideScreen(): boolean {
  const [wide, setWide] = useState(() => matchMedia(WIDE).matches);
  useEffect(() => {
    const query = matchMedia(WIDE);
    const update = () => setWide(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

/**
 * Below the hero the guide walks beside the page in a lane of its own, level with the cursor.
 * It steps aside while the big one in the hero is still in view.
 */
export function Companion({ hero, hidden }: { hero: RefObject<HTMLElement | null>; hidden: boolean }) {
  const mind = useGuide();
  const { line } = useGuideState();
  const walker = useRef<HTMLDivElement>(null);
  const [onStage, setOnStage] = useState(false);

  useEffect(() => {
    if (!hero.current) return;
    const watcher = new IntersectionObserver(([entry]) => setOnStage((entry?.intersectionRatio ?? 1) < 0.45), {
      threshold: [0, 0.45, 1],
    });
    watcher.observe(hero.current);
    return () => watcher.disconnect();
  }, [hero]);

  useEffect(() => {
    const glide = new Glide((y) => {
      if (walker.current) walker.current.style.transform = `translateY(${y.toFixed(2)}px)`;
    });
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const follow = () => {
      const height = walker.current?.offsetHeight ?? 0;
      const level = still || !mind.attention ? (innerHeight - height) / 2 : mind.attention.y - height * 0.6;
      glide.to(Math.max(12, Math.min(innerHeight - height - 12, level)));
    };
    follow();
    const stop = mind.onLook(follow);
    return () => {
      stop();
      glide.stop();
    };
  }, [mind]);

  return (
    <aside className={`companion${onStage && !hidden ? " is-on" : ""}`} aria-hidden="true">
      <div className="companion__lane">
        <div className="companion__walker" ref={walker}>
          <p className="bubble" key={line}>
            {line}
          </p>
          <GuideFigure />
        </div>
      </div>
    </aside>
  );
}

/** For narrow screens and popups: the character next to a heading, with its line underneath. */
export function GuideHeading({ children }: { children?: ReactNode }) {
  const { line } = useGuideState();
  return (
    <div className="guide-heading">
      <GuideFigure />
      <div>
        {children}
        <p aria-hidden="true">{line}</p>
      </div>
    </div>
  );
}

const WAITING_TALK: Aside[] = [
  { line: "I’m watching your channel. Take your time.", feeling: "calm", move: "sway" },
  { line: "Tip: set the video to Public, or I can’t see it.", feeling: "curious", accent: "tilt" },
  { line: "Keep the page link in the description. That’s my clue.", feeling: "warm", accent: "soft-nod" },
  { line: "Already uploaded? Press Check now.", feeling: "curious", accent: "glance" },
  { line: "Can’t wait to see this one.", feeling: "delighted", move: "hop" },
];
const TALK_EVERY_MS = 9000;

/** While an upload is expected, the guide reports each real check and fills the gaps with tips. */
export function useWaitingTalk(isWaiting: boolean, checkedAt: string | undefined): void {
  const mind = useGuide();
  const turn = useRef(0);
  const reported = useRef(checkedAt);

  useEffect(() => {
    if (!isWaiting) return;
    if (checkedAt && reported.current && checkedAt !== reported.current) {
      mind.chat({ line: "Just checked your channel. Not there yet.", feeling: "calm", accent: "shake" });
    }
    reported.current = checkedAt;
  }, [isWaiting, checkedAt, mind]);

  useEffect(() => {
    if (!isWaiting) return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      mind.chat(WAITING_TALK[turn.current % WAITING_TALK.length] ?? {});
      turn.current += 1;
    }, TALK_EVERY_MS);
    return () => clearInterval(timer);
  }, [isWaiting, mind]);
}

const SECTIONS: Section[] = ["ask", "ideas", "releases"];

/** Talks about whichever section crosses the middle of the screen. */
export function useSectionTalk(describe: (section: Section) => Aside, sections: string): void {
  const mind = useGuide();
  const latest = useRef(describe);
  useEffect(() => {
    latest.current = describe;
  });
  const current = useRef<Section>("ask");

  useEffect(() => {
    const watcher = new IntersectionObserver(
      (entries) => {
        const entry = entries.find(({ isIntersecting }) => isIntersecting);
        const section = SECTIONS.find((id) => id === (entry?.target as HTMLElement | undefined)?.dataset.section);
        if (!section || section === current.current) return;
        current.current = section;
        mind.aside(latest.current(section));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    for (const element of document.querySelectorAll("[data-section]")) watcher.observe(element);
    return () => watcher.disconnect();
    // "sections" changes when a section appears or goes away.
  }, [mind, sections]);
}
