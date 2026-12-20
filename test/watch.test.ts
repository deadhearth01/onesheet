import { describe, expect, it } from "vitest";
import { isSecondLookDue, nextLookIn } from "../src/worker/watch";

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 20, 12) + minutes * 60_000).toISOString();
const due = (last: number | null, created: number, now: number) =>
  isSecondLookDue(last === null ? null : at(last), at(created), Date.parse(at(now)));

describe("isSecondLookDue", () => {
  it("looks right away, then often while the upload is likely", () => {
    expect(due(null, 0, 1)).toBe(true);
    expect(due(10, 0, 10.5)).toBe(false);
    expect(due(10, 0, 11)).toBe(true);
  });

  it("slows down to 4 and then 10 minutes", () => {
    expect([due(30, 0, 33), due(30, 0, 34)]).toEqual([false, true]);
    expect([due(100, 0, 109), due(100, 0, 110)]).toEqual([false, true]);
  });

  it("stays under Monid's 200 free calls in a whole day of waiting", () => {
    let calls = 0;
    let last: number | null = null;
    for (let minute = 0; minute < 24 * 60; minute += 1 / 12) {
      if (!due(last, 0, minute)) continue;
      calls += 1;
      last = minute;
    }
    expect(calls).toBeLessThan(180);
  });
});

describe("nextLookIn", () => {
  it("looks every 5 seconds for the first three hours, then every 30", () => {
    expect(nextLookIn(at(0), Date.parse(at(10)))).toBe(5_000);
    expect(nextLookIn(at(0), Date.parse(at(200)))).toBe(30_000);
  });
});
