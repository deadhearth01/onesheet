import type { GuideMind } from "./guide";
import { idleLines, welcomeBack } from "./world";

const IDLE_STEP_MS = 25_000;
const DIZZY_TURNS = 7;

interface Battery extends EventTarget {
  level: number;
  charging: boolean;
}

/** Wires the guide to what happens in the browser: the cursor, scrolling, the tab, the network, the battery. */
export function startSenses(mind: GuideMind): () => void {
  const off = new AbortController();
  const listen = <K extends keyof WindowEventMap>(name: K, act: (event: WindowEventMap[K]) => void) =>
    window.addEventListener(name, act, { passive: true, signal: off.signal });
  const listenOn = (target: EventTarget, name: string, act: (event: Event) => void) =>
    target.addEventListener(name, act, { passive: true, signal: off.signal });
  const spoken = new Map<string, number>();
  /** True at most once per pause, so no joke wears out. */
  const notLately = (name: string, pauseMs: number) => {
    const now = performance.now();
    if (now - (spoken.get(name) ?? -Infinity) < pauseMs) return false;
    spoken.set(name, now);
    return true;
  };

  // Nothing happening
  let idleTimer = 0;
  let idleStep = 0;
  const bore = () => {
    const lines = idleLines(new Date());
    const next = lines[idleStep];
    if (!next || document.hidden) return;
    mind.aside(next);
    idleStep += 1;
    idleTimer = window.setTimeout(bore, IDLE_STEP_MS);
  };
  const wake = () => {
    if (idleStep >= 4) mind.aside({ line: "Oh! I wasn’t sleeping.", feeling: "startled", hold: 1.5, move: "hop" });
    else if (idleStep > 0) mind.aside({ line: "There you are!", feeling: "delighted", move: "hop" });
    idleStep = 0;
    clearTimeout(idleTimer);
    idleTimer = window.setTimeout(bore, IDLE_STEP_MS);
  };

  // The cursor
  let frame = 0;
  let lastX = 0;
  let direction = 0;
  let turns: number[] = [];
  const onPointer = (event: PointerEvent) => {
    wake();
    const point = { x: event.clientX, y: event.clientY };
    const step = point.x - lastX;
    if (Math.abs(step) > 18 && Math.sign(step) !== direction) {
      const now = performance.now();
      direction = Math.sign(step);
      turns = [...turns.filter((at) => now - at < 900), now];
      if (turns.length >= DIZZY_TURNS && notLately("dizzy", 8000)) {
        mind.aside({ line: "Whoa, I’m getting dizzy!", feeling: "startled", hold: 2, move: "wobble" });
      }
    }
    lastX = point.x;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => mind.look(point));
  };
  listen("pointermove", onPointer);
  listen("pointerdown", onPointer);
  listen("keydown", wake);
  listenOn(document.documentElement, "pointerleave", () => {
    if (notLately("left", 45_000)) mind.chat({ line: "Hey, where did you go?", feeling: "unsure", accent: "glance" });
  });

  // Scrolling has weight: fast moves drag the body along
  let lastScroll = scrollY;
  let lastScrollAt = performance.now();
  listen("scroll", () => {
    wake();
    const now = performance.now();
    const speed = (scrollY - lastScroll) / Math.max(8, now - lastScrollAt);
    lastScroll = scrollY;
    lastScrollAt = now;
    mind.drag(speed);
    if (Math.abs(speed) > 14 && notLately("fast-scroll", 30_000)) mind.aside({ line: "Wheee! Not so fast!", feeling: "startled", hold: 1.5 });
    // Without a mouse, scrolling is the best sign of where someone is looking.
    if (matchMedia("(hover: none)").matches) mind.look({ x: innerWidth / 2, y: innerHeight * 0.65 });
  });

  // Fields outside the topic box, which does its own, finer tracking
  const onField = (event: Event) => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) || field.id === "topic") return;
    if (field.type === "radio") return;
    if (field.type === "password") return event.type === "input" ? mind.aside({ move: "tap" }) : undefined;
    mind.lookAt(field, 1400);
    mind.aside(event.type === "input" ? { move: "tap" } : { accent: "tilt" });
  };
  listenOn(document, "focusin", onField);
  listenOn(document, "input", onField);

  // The tab, the window and the network
  let hiddenAt = 0;
  listenOn(document, "visibilitychange", () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      clearTimeout(idleTimer);
      return;
    }
    idleStep = 0;
    wake();
    const hello = welcomeBack(Date.now() - hiddenAt, new Date());
    if (hello) mind.aside(hello);
  });
  listen("offline", () => mind.aside({ line: "The internet is gone! I’ll wait with you.", feeling: "unsure", hold: 60, move: "wobble" }));
  listen("online", () => mind.aside({ line: "We’re back online!", feeling: "delighted", move: "hop" }));
  let width = innerWidth;
  listen("resize", () => {
    // Phone keyboards change the height, so only a real change of width counts.
    if (Math.abs(innerWidth - width) < 120) return;
    const bigger = innerWidth > width;
    width = innerWidth;
    if (notLately("resize", 10_000)) {
      mind.aside({ line: bigger ? "Ahh, more room!" : "Cosy in here.", feeling: bigger ? "delighted" : "warm", move: "sway" });
    }
  });

  // The battery, where the browser shares it
  const withBattery = navigator as Navigator & { getBattery?: () => Promise<Battery> };
  withBattery
    .getBattery?.()
    .then((battery) => {
      const check = () => {
        if (off.signal.aborted || battery.charging || battery.level > 0.15 || !notLately("battery", 600_000)) return;
        mind.chat({ line: `Your battery is at ${Math.round(battery.level * 100)}%. Plug in?`, feeling: "unsure", accent: "tilt" });
      };
      setTimeout(check, 20_000);
      listenOn(battery, "levelchange", check);
      listenOn(battery, "chargingchange", () => {
        if (battery.charging && battery.level < 0.4) mind.chat({ line: "Mmm, electricity.", feeling: "delighted", move: "hop" });
      });
    })
    .catch(() => undefined);

  wake();
  return () => {
    off.abort();
    clearTimeout(idleTimer);
    cancelAnimationFrame(frame);
  };
}
