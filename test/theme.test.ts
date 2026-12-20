import { describe, expect, it } from "vitest";
import { contrast, DEFAULT_THEMES, themeFromPixels } from "../src/worker/theme";

function picture(colours: [number, number, number][]) {
  const size = 40;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i += 1) {
    const [r, g, b] = colours[Math.floor((i / (size * size)) * colours.length)] ?? [0, 0, 0];
    data.set([r, g, b, 255], i * 4);
  }
  return { width: size, height: size, data };
}

describe("themeFromPixels", () => {
  const covers: Record<string, [number, number, number][]> = {
    "blue night with an orange light": [[20, 30, 90], [20, 30, 90], [30, 50, 120], [240, 140, 40]],
    "bright pink sky": [[250, 200, 220], [255, 225, 235], [240, 170, 200], [250, 240, 200]],
    "green forest": [[20, 80, 40], [40, 120, 60], [15, 50, 25]],
    "pure red": [[255, 0, 0]],
    "yellow on white": [[255, 240, 60], [255, 255, 255]],
  };

  it.each(Object.entries(covers))("keeps every text readable: %s", (_, colours) => {
    for (const kind of ["song", "film"] as const) {
      const theme = themeFromPixels(picture(colours), kind);
      expect(contrast(theme.sheet, theme.ink)).toBeGreaterThanOrEqual(7);
      expect(contrast(theme.sheet, theme.soft)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.belt, theme.beltInk)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.belt, theme.sheet)).toBeGreaterThanOrEqual(2.5);
    }
  });

  it("gives different covers different pages", () => {
    const sheets = Object.values(covers).map((colours) => themeFromPixels(picture(colours), "song").sheet);
    expect(new Set(sheets).size).toBe(sheets.length);
  });

  it("falls back for black and white covers", () => {
    expect(themeFromPixels(picture([[128, 128, 128]]), "film")).toEqual(DEFAULT_THEMES.film);
  });
});
