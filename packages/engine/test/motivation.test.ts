import { describe, expect, it } from "vitest";
import { computeBadges, weekKey, weekMet, weekStart, weeklyStreak, type BadgeInput, type WeekRecord } from "../src";

const wk = (key: string, done: number, opts: Partial<WeekRecord> = {}): WeekRecord => ({ key, semester: 0, planned: 10, done, partly: 0, paused: false, ...opts });

describe("weeks", () => {
  it("makes ISO week keys and Monday starts", () => {
    expect(weekKey(new Date(2026, 11, 15))).toBe("2026-W51");
    expect(weekKey(new Date(2027, 0, 1))).toBe("2026-W53"); // Friday 1 Jan 2027 belongs to 2026's last week
    expect(weekStart(new Date(2026, 11, 17)).getDate()).toBe(14);
  });
  it("meets the week at 60%, partly counting half", () => {
    expect(weekMet(wk("a", 6))).toBe(true);
    expect(weekMet(wk("a", 5))).toBe(false);
    expect(weekMet(wk("a", 4, { partly: 4 }))).toBe(true);
    expect(weekMet(wk("a", 0, { planned: 0 }))).toBe(false);
  });
});

describe("weekly streak", () => {
  it("counts weeks in a row and keeps the best", () => {
    const r = weeklyStreak([wk("1", 8), wk("2", 7), wk("3", 9), wk("4", 1), wk("5", 1), wk("6", 8)], "7");
    expect(r).toMatchObject({ current: 1, best: 3 });
  });
  it("forgives one missed week per semester", () => {
    const r = weeklyStreak([wk("1", 8), wk("2", 2), wk("3", 8)], "4");
    expect(r).toMatchObject({ current: 2, best: 2, restUsed: true });
    const twice = weeklyStreak([wk("1", 8), wk("2", 2), wk("3", 8), wk("4", 2)], "5");
    expect(twice.current).toBe(0);
  });
  it("gives a new rest week each semester", () => {
    const r = weeklyStreak([wk("1", 8), wk("2", 2), wk("3", 8), wk("4", 2, { semester: 1 }), wk("5", 8, { semester: 1 })], "6");
    expect(r.current).toBe(3);
  });
  it("skips paused weeks (vacation, strikes) without breaking", () => {
    const r = weeklyStreak([wk("1", 8), wk("2", 0, { paused: true }), wk("3", 0, { paused: true }), wk("4", 8)], "5");
    expect(r.current).toBe(2);
  });
  it("does not break on the week still in progress", () => {
    expect(weeklyStreak([wk("1", 8), wk("2", 8), wk("3", 1)], "3").current).toBe(2);
    expect(weeklyStreak([wk("1", 8), wk("2", 8), wk("3", 7)], "3").current).toBe(3);
  });
});

describe("badges", () => {
  const T = (credits: number, gpa: number) => ({ credits, points10: Math.round(gpa * 10 * credits) });
  const base: BadgeInput = {
    hasResults: true, hasTarget: true, hasTimetable: false, reviewedSemester: false,
    semesters: [
      { index: 0, label: "L100 S1", tally: T(18, 3.5), target100: 360 },
      { index: 1, label: "L100 S2", tally: T(18, 3.0), target100: 365 },
      { index: 2, label: "L200 S1", tally: T(18, 3.8), target100: 370 },
    ],
    turnarounds: [{ prefix: "STA", before: 2.0, now: 3.0 }],
    cgpa: T(54, 3.43),
    bestStreak: 5,
    allCoursesOnTrack: false,
  };
  const b = Object.fromEntries(computeBadges(base).map((x) => [x.id, x]));

  it("rewards setup steps", () => {
    expect(b["results-in"]!.earned).toBe(true);
    expect(b["plan-ready"]!.earned).toBe(false);
  });
  it("rewards growth, including a comeback after a tough semester", () => {
    expect(b["moved-up"]).toMatchObject({ earned: true, detail: "3.00 → 3.80 (L200 S1)" });
    expect(b["comeback"]).toMatchObject({ earned: true });
    expect(b["comeback"]!.detail).toContain("3.00 in L100 S2");
    expect(b["turnaround"]).toMatchObject({ earned: true, detail: "STA: 2.00 → 3.00" });
  });
  it("rewards targets with the student's own numbers", () => {
    expect(b["target-met"]).toMatchObject({ earned: true, detail: "3.80 against 3.70 (L200 S1)" });
    expect(b["beat-by-020"]!.earned).toBe(false); // 3.80 vs 3.70 is only 0.10
    expect(b["first-class-pace"]!.earned).toBe(false); // CGPA 3.43
  });
  it("shows streak progress", () => {
    expect(b["streak-4"]).toMatchObject({ earned: true, detail: "Best streak: 5 weeks" });
    expect(b["streak-8"]!.progress).toBeCloseTo(5 / 8);
  });
  it("a student with only tough semesters still has badges within reach, and none taken away", () => {
    const tough = computeBadges({ ...base, semesters: [{ index: 0, label: "S1", tally: T(18, 2.0), target100: 300 }], turnarounds: [], bestStreak: 0, cgpa: T(18, 2) });
    expect(tough.filter((x) => x.earned).map((x) => x.id)).toEqual(["results-in", "target-set"]);
    expect(tough.length).toBe(14);
  });
});
