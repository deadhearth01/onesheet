import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { GuideFigure, useGuide, useGuideState } from "./guide";
import { Glide } from "./motion";

/**
 * Where the travelling guide is:
 * home: resting inside the hero, where the big one takes over.
 * stage: in the middle of the gradient while ideas are written.
 * lane: beside the page on wide screens, level with the cursor.
 * dock: in the bar at the bottom of a phone.
 */
export type Spot = "home" | "stage" | "lane" | "dock";

interface Places {
  hero: RefObject<HTMLElement | null>;
  stage: RefObject<HTMLElement | null>;
  lane: RefObject<HTMLElement | null>;
  dock: RefObject<HTMLElement | null>;
}

/** One character that flies between its places. It's never recreated, so it always moves instead of popping up. */
export function Companion({ spot, places }: { spot: Spot; places: Places }) {
  const mind = useGuide();
  const { line } = useGuideState();
  const walker = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const at = { x: 0, y: 0, size: 1 };
    const draw = () => {
      const element = walker.current;
      if (!element) return;
      const left = at.x - element.offsetWidth / 2;
      const top = at.y - element.offsetHeight / 2;
      element.style.transform = `translate3d(${left.toFixed(2)}px, ${top.toFixed(2)}px, 0) scale(${at.size.toFixed(4)})`;
    };
    glides.current ??= {
      x: new Glide((value) => ((at.x = value), draw())),
      y: new Glide((value) => ((at.y = value), draw())),
      size: new Glide((value) => ((at.size = value), draw()), 0.001),
    };
    return () => {
      for (const glide of Object.values(glides.current ?? {})) glide.stop();
      glides.current = null;
    };
  }, []);

  const glides = useRef<{ x: Glide; y: Glide; size: Glide } | null>(null);

  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const go = () => {
      const figure = walker.current;
      const glide = glides.current;
      if (!figure || !glide) return;
      const { offsetWidth: width, offsetHeight: height } = figure;
      let x = innerWidth / 2;
      let y = innerHeight / 2;
      let size = 1;

      if (spot === "stage") {
        const box = places.stage.current?.getBoundingClientRect();
        if (box) y = box.top + Math.min(box.height, innerHeight) / 2;
        size = Math.min(1.5, (innerWidth * 0.95) / width, (innerHeight * 0.62) / height);
      } else if (spot === "lane") {
        const box = places.lane.current?.getBoundingClientRect();
        if (box) x = box.left + box.width / 2;
        const level = still || !mind.attention ? innerHeight / 2 : mind.attention.y;
        y = Math.max(height * 0.62, Math.min(innerHeight - height * 0.46, level));
      } else if (spot === "dock") {
        // Offsets ignore the bar's own slide-in, so the guide heads for where the bar will be.
        const slot = places.dock.current;
        const bar = slot?.parentElement;
        size = 0.46;
        if (slot && bar) {
          x = bar.offsetLeft + slot.offsetLeft + slot.offsetWidth / 2;
          y = bar.offsetTop + bar.offsetHeight - (height * size) / 2 + 10;
        }
      } else {
        const box = places.hero.current?.querySelector(".scene__guide")?.getBoundingClientRect();
        if (box) {
          x = box.left + box.width / 2;
          y = box.top + box.height / 2;
          size = box.width / width;
        }
      }
      if (still) glide.x.jump(x), glide.y.jump(y), glide.size.jump(size);
      else glide.x.to(x), glide.y.to(y), glide.size.to(size);
    };
    go();
    const stopLooking = spot === "lane" ? mind.onLook(go) : undefined;
    window.addEventListener("scroll", go, { passive: true });
    window.addEventListener("resize", go);
    return () => {
      stopLooking?.();
      window.removeEventListener("scroll", go);
      window.removeEventListener("resize", go);
    };
  }, [spot, places, mind]);

  return (
    <div className={`companion companion--${spot}`} aria-hidden="true">
      <div className="companion__walker" ref={walker}>
        <p className="bubble" key={line}>
          {line}
        </p>
        <GuideFigure />
      </div>
    </div>
  );
}

/** The phone's bottom bar: the guide stands in it, says its line, and the main button sits by the thumb. */
export function Dock({ slot, children }: { slot: RefObject<HTMLDivElement | null>; children: ReactNode }) {
  const { line } = useGuideState();
  return (
    <div className="dock">
      <div className="dock__slot" ref={slot} />
      <p aria-hidden="true">{line}</p>
      {children}
    </div>
  );
}

/** Colour that spreads out from the guide while ideas are written, and fades once they're here. */
export function Aurora({ isOn, stage }: { isOn: boolean; stage: RefObject<HTMLDivElement | null> }) {
  const canvas = useRef<HTMLDivElement>(null);
  const [shader, setShader] = useState<{ setSpeed: (speed?: number) => void } | null>(null);

  useEffect(() => {
    if (!isOn || shader || !canvas.current) return;
    const element = canvas.current;
    let cancelled = false;
    import("./aurora")
      .then(({ paintAurora }) => {
        if (!cancelled) setShader(paintAurora(element));
      })
      // Without WebGL the plain CSS gradient underneath does the job.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isOn, shader]);

  useEffect(() => {
    if (!shader) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isOn) {
      shader.setSpeed(still ? 0 : 0.9);
      return;
    }
    const rest = setTimeout(() => shader.setSpeed(0), 1400);
    return () => clearTimeout(rest);
  }, [isOn, shader]);

  return (
    <div className={`aurora${isOn ? " is-on" : ""}`} ref={stage} aria-hidden="true">
      <div className="aurora__paint" ref={canvas} />
    </div>
  );
}
