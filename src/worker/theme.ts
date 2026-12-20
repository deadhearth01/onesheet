import { decode } from "jpeg-js";
import type { Kind, Theme } from "../shared/types";

/** Colours before a cover exists, or when it can't be read. */
export const DEFAULT_THEMES: Record<Kind, Theme> = {
  song: { sheet: "#1d1256", ink: "#faf9ff", soft: "#cbc2ff", belt: "#ffb31a", beltInk: "#17103f" },
  film: { sheet: "#42102f", ink: "#fff5fa", soft: "#e6b3d0", belt: "#ffb31a", beltInk: "#2b0a1f" },
};

interface Lch {
  l: number;
  c: number;
  h: number;
}

interface Pixels {
  width: number;
  height: number;
  data: Uint8Array;
}

/** Picks page colours from the smallest YouTube thumbnail (120 by 90), which is plenty for colour. */
export async function themeFromCover(videoId: string, kind: Kind): Promise<Theme> {
  const response = await fetch(`https://i.ytimg.com/vi/${videoId}/default.jpg`);
  if (!response.ok) return DEFAULT_THEMES[kind];
  const image = decode(new Uint8Array(await response.arrayBuffer()), { useTArray: true });
  return themeFromPixels(image, kind);
}

export function themeFromPixels({ width, height, data }: Pixels, kind: Kind): Theme {
  // 24 hue slots, weighted by how colourful each pixel is. Near-black rows are YouTube's letterbox bars.
  const slots = Array.from({ length: 24 }, () => ({ weight: 0, x: 0, y: 0, c: 0 }));
  let lightness = 0;
  let counted = 0;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const at = (y * width + x) * 4;
      const { l, c, h } = toLch(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0);
      if (l < 0.08) continue;
      lightness += l;
      counted += 1;
      if (c < 0.03) continue;
      const slot = slots[Math.floor((((h % 360) + 360) % 360) / 15)];
      if (!slot) continue;
      const radians = (h * Math.PI) / 180;
      slot.weight += c;
      slot.x += Math.cos(radians) * c;
      slot.y += Math.sin(radians) * c;
      slot.c = Math.max(slot.c, c);
    }
  }
  const ranked = slots
    .filter((slot) => slot.weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .map((slot) => ({ hue: (Math.atan2(slot.y, slot.x) * 180) / Math.PI, chroma: slot.c, weight: slot.weight }));
  const main = ranked[0];
  if (!main || counted === 0) return DEFAULT_THEMES[kind];

  // The belt takes the strongest colour that is clearly different from the page. If there is none, use the opposite.
  const other = ranked.find((slot) => hueGap(slot.hue, main.hue) >= 50 && slot.weight >= main.weight * 0.04);
  const beltHue = other?.hue ?? main.hue + 180;
  const beltChroma = Math.min(0.17, Math.max(0.11, other?.chroma ?? 0.13));
  const sheetChroma = Math.min(0.075, Math.max(0.03, main.chroma * 0.5));

  const isBright = lightness / counted > 0.68;
  const sheet = isBright ? { l: 0.9, c: sheetChroma * 0.7, h: main.hue } : { l: 0.25, c: sheetChroma, h: main.hue };
  const belt = { l: isBright ? 0.62 : 0.8, c: beltChroma, h: beltHue };
  return {
    sheet: toHex(sheet),
    ink: toHex(isBright ? { l: 0.2, c: 0.04, h: main.hue } : { l: 0.965, c: 0.012, h: main.hue }),
    soft: toHex(isBright ? { l: 0.4, c: 0.05, h: main.hue } : { l: 0.8, c: 0.04, h: main.hue }),
    belt: toHex(belt),
    beltInk: readableOn(toHex(belt), toHex({ l: 0.17, c: 0.04, h: main.hue })),
  };
}

function readableOn(background: string, dark: string): string {
  return contrast(background, dark) >= contrast(background, "#ffffff") ? dark : "#ffffff";
}

export function contrast(a: string, b: string): number {
  const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => toLinear(parseInt(hex.slice(at, at + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function hueGap(a: number, b: number): number {
  const gap = Math.abs(a - b) % 360;
  return gap > 180 ? 360 - gap : gap;
}

function toLinear(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** sRGB to OKLCH, a colour space where equal steps look equal. */
function toLch(red: number, green: number, blue: number): Lch {
  const r = toLinear(red);
  const g = toLinear(green);
  const b = toLinear(blue);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const labA = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const labB = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    c: Math.hypot(labA, labB),
    h: (Math.atan2(labB, labA) * 180) / Math.PI,
  };
}

function toHex({ l, c, h }: Lch): string {
  const radians = (h * Math.PI) / 180;
  const a = Math.cos(radians) * c;
  const b = Math.sin(radians) * c;
  const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ];
  const channels = linear.map((value) => {
    const clamped = Math.min(1, Math.max(0, value));
    const gamma = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055;
    return Math.round(gamma * 255).toString(16).padStart(2, "0");
  });
  return `#${channels.join("")}`;
}
