import { describe, expect, it } from "vitest";
import { isSecondLookDue } from "../src/worker/watch";

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 20, 12) + minutes * 60_000).toISOString();
const due = (last: number | null, created: number, now: number) =>
  isSecondLookDue(last === null ? null : at(last), at(created), Date.parse(at(now)));

describe("isSecondLookDue", () => {
  it("looks right away, then every 4 minutes in the first hour", () => {
    expect(due(null, 0, 1)).toBe(true);
    expect(due(10, 0, 12)).toBe(false);
    expect(due(10, 0, 14)).toBe(true);
  });

  it("slows down to every 10 minutes after that", () => {
    expect(due(100, 0, 106)).toBe(false);
    expect(due(100, 0, 110)).toBe(true);
  });

  it("stays under Monid's 200 free calls in a day of waiting", () => {
    let calls = 0;
    let last: number | null = null;
    for (let minute = 0; minute < 24 * 60; minute += 2) {
      if (!due(last, 0, minute)) continue;
      calls += 1;
      last = minute;
    }
    expect(calls).toBeLessThan(170);
  });
});
