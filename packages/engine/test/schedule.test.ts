import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, allocate, buildWeek, formatTime, parseTime, suggestedWeeklyMinutes, type CourseLoad, type Lecture } from "../src";

const T = (s: string) => parseTime(s)!;
const courses: CourseLoad[] = [
  { code: "ECO 201", credits: 3, difficulty: 2 },
  { code: "STA 201", credits: 3, difficulty: 3 },
  { code: "MTH 201", credits: 3, difficulty: 1 },
  { code: "ECO 203", credits: 3, difficulty: 2 },
  { code: "GST 201", credits: 2, difficulty: 1 },
];
const lectures: Lecture[] = [
  { code: "ECO 201", day: 0, start: T("8:00"), end: T("10:00") },
  { code: "STA 201", day: 0, start: T("13:30"), end: T("15:30") },
  { code: "MTH 201", day: 1, start: T("10:30"), end: T("12:30") },
  { code: "ECO 203", day: 2, start: T("8:00"), end: T("10:00") },
  { code: "STA 201", day: 3, start: T("15:30"), end: T("17:30") },
  { code: "GST 201", day: 4, start: T("10:00"), end: T("11:00") },
];
const commitments = [{ label: "Fellowship", day: 2, start: T("18:00"), end: T("20:00") }];
const week = buildWeek({ courses, lectures, commitments, prefs: DEFAULT_PREFS, weeklyMinutes: 14 * 60 });
const overlap = (a: { day: number; start: number; end: number }, b: typeof a) => a.day === b.day && a.start < b.end && b.start < a.end;

describe("allocation", () => {
  it("gives every course a fair minimum and harder courses more", () => {
    const a = allocate(courses, 14 * 60);
    expect(a.reduce((s, x) => s + x.minutes, 0)).toBe(14 * 60);
    for (const x of a) expect(x.minutes).toBeGreaterThanOrEqual(60);
    const by = Object.fromEntries(a.map((x) => [x.code, x.minutes]));
    expect(by["STA 201"]!).toBeGreaterThan(by["MTH 201"]!); // same credits, harder
    expect(by["MTH 201"]!).toBeGreaterThan(by["GST 201"]!); // same difficulty, more credits
  });
  it("suggests more hours when the target needs a faster pace", () => {
    expect(suggestedWeeklyMinutes(15)).toBe(15 * 60);
    expect(suggestedWeeklyMinutes(15, 3.7, 3.0)).toBeGreaterThan(suggestedWeeklyMinutes(15, 3.0, 3.5));
  });
});

describe("weekly timetable", () => {
  it("places all the hours in a normal week", () => {
    expect(week.placedMinutes).toBe(week.totalMinutes);
  });
  it("never clashes with lectures, commitments, meals or other sessions", () => {
    for (const b of week.blocks) {
      for (const l of [...lectures, ...commitments]) expect(overlap(b, l)).toBe(false);
      for (const meal of [[750, 810], [1110, 1170]]) expect(overlap(b, { day: b.day, start: meal[0]!, end: meal[1]! })).toBe(false);
    }
    week.blocks.forEach((a, i) => week.blocks.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBe(false)));
  });
  it("keeps the rest day free, stays within waking hours and the daily limit", () => {
    expect(week.blocks.some((b) => b.day === 6)).toBe(false);
    for (const b of week.blocks) {
      expect(b.start).toBeGreaterThanOrEqual(DEFAULT_PREFS.wake);
      expect(b.end).toBeLessThanOrEqual(DEFAULT_PREFS.sleep);
    }
    for (let d = 0; d < 7; d++) expect(week.blocks.filter((b) => b.day === d).reduce((s, b) => s + b.end - b.start, 0)).toBeLessThanOrEqual(DEFAULT_PREFS.maxPerDay);
  });
  it("adds a same-day review after lectures", () => {
    const review = week.blocks.find((b) => b.kind === "review" && b.code === "ECO 201");
    expect(review).toMatchObject({ day: 0 });
    expect(review!.start).toBeGreaterThanOrEqual(T("10:00"));
  });
  it("spreads a course over the week rather than cramming one day", () => {
    const sta = week.blocks.filter((b) => b.code === "STA 201");
    expect(new Set(sta.map((b) => b.day)).size).toBeGreaterThanOrEqual(3);
  });
  it("is the same every time for the same inputs", () => {
    expect(buildWeek({ courses, lectures, commitments, prefs: DEFAULT_PREFS, weeklyMinutes: 14 * 60 })).toEqual(week);
  });
  it("reports what could not fit when the week is too full", () => {
    const tight = buildWeek({ courses, lectures, commitments, prefs: { ...DEFAULT_PREFS, maxPerDay: 60, restDay: 6 }, weeklyMinutes: 20 * 60 });
    expect(tight.placedMinutes).toBeLessThan(tight.totalMinutes);
    expect(tight.placedMinutes).toBeLessThanOrEqual(6 * 60);
  });
  it("reads and writes times", () => {
    expect(parseTime("8:30")).toBe(510);
    expect(parseTime("24:00")).toBeNull();
    expect(formatTime(510)).toBe("8:30");
  });
  it("property: never clashes and never exceeds limits, for any week", () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ day: fc.integer({ min: 0, max: 6 }), h: fc.integer({ min: 7, max: 18 }), len: fc.integer({ min: 1, max: 3 }), c: fc.integer({ min: 0, max: 4 }) }), { maxLength: 14 }),
        fc.integer({ min: 0, max: 30 }),
        fc.constantFrom<"morning" | "afternoon" | "evening" | "any">("morning", "afternoon", "evening", "any"),
        (lec, hours, prefer) => {
          const ls: Lecture[] = lec.map((x) => ({ code: courses[x.c]!.code, day: x.day, start: x.h * 60, end: (x.h + x.len) * 60 }));
          const prefs = { ...DEFAULT_PREFS, prefer };
          const w = buildWeek({ courses, lectures: ls, commitments: [], prefs, weeklyMinutes: hours * 60 });
          expect(w.placedMinutes).toBeLessThanOrEqual(w.totalMinutes);
          for (const b of w.blocks) {
            expect(b.day).not.toBe(6);
            for (const l of ls) expect(overlap(b, l)).toBe(false);
          }
          w.blocks.forEach((a, i) => w.blocks.slice(i + 1).forEach((o) => expect(overlap(a, o)).toBe(false)));
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe("realistic hours", () => {
  it("with no preference, avoids very early and very late sessions when there is room", () => {
    const w = buildWeek({ courses, lectures, commitments, prefs: DEFAULT_PREFS, weeklyMinutes: 14 * 60 });
    const odd = w.blocks.filter((b) => b.start < 7 * 60 || b.start >= 21 * 60);
    expect(odd).toEqual([]);
  });
  it("honours a morning preference", () => {
    const w = buildWeek({ courses, lectures, commitments, prefs: { ...DEFAULT_PREFS, prefer: "morning" }, weeklyMinutes: 10 * 60 });
    const study = w.blocks.filter((b) => b.kind === "study");
    expect(study.filter((b) => b.start < 12 * 60).length / study.length).toBeGreaterThan(0.7);
  });
});
