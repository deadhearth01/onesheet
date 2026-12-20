import {
  type PointerEvent as ReactPointerEvent,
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
import { controlEyelids } from "./eyelids";
import { Body } from "./motion";
import { startSenses } from "./senses";
import type { Section } from "./talk";
import { greeting } from "./world";

/** Steps in the job. Each one has a fixed face and line, and screen readers hear the important ones. */
export type Moment =
  | "settings"
  | "sign-in"
  | "welcome"
  | "song"
  | "film"
  | "English"
  | "Telugu"
  | "Hindi"
  | "surprise"
  | "surprised"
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
  settings: { line: "Channel first, then Telegram. Easy.", feeling: "warm", hold: 4, activity: "listen", move: "sway" },
  welcome: { line: "You’re in! What are we releasing?", feeling: "delighted", hold: 3, activity: "idle", move: "hop", announce: true },
  "sign-in": { line: "Psst. What’s the passcode?", feeling: "curious", hold: 4, activity: "listen", move: "sway" },
  song: { line: "A song! Turn it up.", feeling: "delighted", hold: 2, activity: "listen", move: "hop" },
  film: { line: "A film! Lights down.", feeling: "curious", hold: 2.5, activity: "listen", move: "bow" },
  English: { line: "English it is!", feeling: "warm", hold: 2.5, activity: "listen", move: "sway" },
  Telugu: { line: "నమస్కారం! Telugu it is.", feeling: "delighted", hold: 3, activity: "listen", move: "bow" },
  Hindi: { line: "नमस्ते! Hindi it is.", feeling: "warm", hold: 3, activity: "listen", move: "bow" },
  surprise: { line: "Ooh! Let me think of one for you…", feeling: "delighted", hold: 6, activity: "idle", move: "hop", announce: true },
  surprised: { line: "How about this? Let’s see what it could be!", feeling: "delighted", hold: 4, activity: "idle", move: "hop" },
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

// The character lives outside React's hot updates, so while developing, reload instead of mixing old and new code.
if (import.meta.hot) import.meta.hot.accept(() => location.reload());

/** Everything the character knows, kept outside React so cursor moves never re-render the page. */
export class GuideMind {
  visi: VisiStore | null = null;
  attention: Point | null = null;
  eyesShut = false;
  private busy = false;
  private spokeAt = 0;
  private quietUntil = 0;
  private heldUntil = 0;
  private followers = new Set<() => void>();
  private movers = new Set<(move: Move) => void>();
  private bodies = new Set<Body>();
  private setLine: (line: string, announce: boolean) => void = () => undefined;

  connect(setLine: (line: string, announce: boolean) => void): void {
    this.setLine = setLine;
  }

  react = (moment: Moment): void => {
    const { line, feeling, hold, activity, move, announce = false } = REACTIONS[moment];
    this.busy = activity === "work";
    this.spokeAt = performance.now();
    // Important news gets a moment before small reactions may talk over it.
    this.quietUntil = announce ? this.spokeAt + 2200 : 0;
    this.setLine(line, announce);
    if (activity === "work") this.visi?.work();
    else if (activity === "listen") this.visi?.listen();
    else this.visi?.idle();
    this.visi?.feel(feeling, { hold, over: 0.55 });
    if (move) this.move(move);
  };

  aside = ({ line, feeling, hold = 2.5, accent, move }: Aside): void => {
    // Don't chatter over real work.
    if (this.busy || performance.now() < this.quietUntil) return;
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

  /** Changes the line without changing what it's doing, even in the middle of work. */
  narrate = (line: string): void => {
    this.setLine(line, false);
    this.move("sway");
  };

  /** Small talk for quiet moments. It never interrupts something said in the last few seconds. */
  chat = (aside: Aside): void => {
    if (performance.now() - this.spokeAt > 6500) this.aside(aside);
  };

  /** For secrets: shuts its eyes and turns away from the field until told it may look again. */
  coverEyes = (field: Element): void => {
    const box = field.getBoundingClientRect();
    this.heldUntil = 0;
    this.look({ x: box.left - innerWidth * 0.3, y: box.top - innerHeight * 0.5 });
    this.eyesShut = true;
    this.aside({ line: "I’m not looking. Promise!", feeling: "warm", hold: 600, move: "sway" });
  };

  uncoverEyes = (): void => {
    if (!this.eyesShut) return;
    this.eyesShut = false;
    this.aside({ line: "Can I look now?", feeling: "curious", move: "hop" });
  };

  /** Looks at a spot. With a hold, the cursor can't steal the gaze back until it ends. */
  look = (point: Point, holdMs = 0): void => {
    if (this.eyesShut) return;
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

  /** Bodies that can be picked up, dropped and dragged along. */
  addBody(body: Body): () => void {
    this.bodies.add(body);
    return () => void this.bodies.delete(body);
  }

  hold(x: number, y: number): void {
    for (const body of this.bodies) body.hold(x, y);
  }

  drop(): void {
    for (const body of this.bodies) body.drop();
  }

  drag(speed: number): void {
    for (const body of this.bodies) body.drag(speed);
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
  const [line, setLine] = useState(() => greeting(new Date()).line ?? "");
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
        const visi = createVisi({ head: "big", body: "mountain", restingMood: "warm", spikiness: 0.3, followPointer: false, ballWhileWorking: false });
        mind.visi = visi;
        setPuppet({ visi, Visi });
        mind.aside(greeting(new Date()));
      })
      .catch(() => undefined);
    const stopSenses = startSenses(mind);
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
    const removeBody = still.matches ? () => undefined : mind.addBody(body);
    const stopLooking = mind.onLook(follow);
    // A figure that appears later, such as in a popup, starts by looking where the others look.
    follow();
    const stopMoving = mind.onMove((move) => {
      if (!still.matches) body.move(move);
    });
    return () => {
      stopLooking();
      stopMoving();
      removeBody();
      body.stop();
    };
  }, [mind]);

  useEffect(() => {
    const canvas = figure.current?.querySelector("canvas");
    if (puppet && canvas) controlEyelids(canvas, () => mind.eyesShut);
  }, [puppet, mind]);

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

/** The full character. Click to poke it, or pick it up and let gravity do the rest. */
export function GuideCharacter() {
  const mind = useGuide();
  const pokes = useRef(0);
  const grab = useRef<{ x: number; y: number; size: number; carried: boolean } | null>(null);

  const onMove = (event: ReactPointerEvent) => {
    const hand = grab.current;
    if (!hand) return;
    const x = event.clientX - hand.x;
    const y = event.clientY - hand.y;
    if (!hand.carried && Math.hypot(x, y) < 8) return;
    if (!hand.carried) mind.aside({ line: "Hey! I’m afraid of heights!", feeling: "startled", hold: 30 });
    hand.carried = true;
    mind.hold((x / hand.size) * 100, (y / hand.size) * 100);
  };
  const letGo = () => {
    if (!grab.current?.carried) return;
    mind.drop();
    mind.aside({ line: "Oof. Yep, gravity still works.", feeling: "unsure", hold: 2.5 });
  };

  return (
    <button
      type="button"
      className="scene__guide"
      aria-label="Poke the guide"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        grab.current = { x: event.clientX, y: event.clientY, size: event.currentTarget.offsetWidth, carried: false };
      }}
      onPointerMove={onMove}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onClick={() => {
        const wasCarried = grab.current?.carried;
        grab.current = null;
        if (wasCarried) return;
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

/** In popups: the character next to the heading, with its line underneath. */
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

const WRITING_TALK = [
  "Writing 6 ideas. Give me 10 seconds.",
  "Trying out titles…",
  "Ooh, that one’s good.",
  "Picking the hashtags…",
  "Almost there…",
];

/** Keeps talking while ideas are on their way, so the wait never feels stuck. */
export function useWritingTalk(isWriting: boolean): void {
  const mind = useGuide();
  useEffect(() => {
    if (!isWriting) return;
    let turn = 0;
    const timer = setInterval(() => {
      turn = Math.min(turn + 1, WRITING_TALK.length - 1);
      mind.narrate(WRITING_TALK[turn] ?? "");
    }, 2600);
    return () => clearInterval(timer);
  }, [isWriting, mind]);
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
