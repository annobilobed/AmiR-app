/*
 * Weekly study timetable (FR-7.2, FR-7.4). Deterministic: the same inputs always give the same week.
 * Days are 0 = Monday ... 6 = Sunday; times are minutes after midnight (8:30 = 510).
 *
 * 1. Hours: every course gets a fair minimum, and the rest goes by credits x difficulty.
 * 2. Placement: first a review session on the day of each lecture (while it is fresh), then the rest
 *    spread across the week, never on top of lectures, commitments, meals or sleep, with a rest day,
 *    a daily limit and a short break between sessions.
 */

export type Difficulty = 1 | 2 | 3; // easy, medium, hard

export interface TimeSlot {
  day: number;
  start: number;
  end: number;
}

export interface Lecture extends TimeSlot {
  code: string;
}

export interface Commitment extends TimeSlot {
  label: string;
}

export interface StudyPrefs {
  /** Earliest study time and bedtime (minutes). */
  wake: number;
  sleep: number;
  /** When the student studies best. */
  prefer: "morning" | "afternoon" | "evening" | "any";
  /** A day with no study at all, or null. */
  restDay: number | null;
  /** Most study minutes in one day. */
  maxPerDay: number;
}

export interface CourseLoad {
  code: string;
  credits: number;
  difficulty: Difficulty;
  /** Why this course is rated as it is (shown to the student). */
  reasons?: string[];
}

export interface StudyBlock extends TimeSlot {
  id: string;
  code: string;
  kind: "review" | "study";
}

export interface CourseAllocation {
  code: string;
  minutes: number;
  placed: number;
  difficulty: Difficulty;
  reasons: string[];
}

export interface WeekPlan {
  blocks: StudyBlock[];
  allocations: CourseAllocation[];
  totalMinutes: number;
  placedMinutes: number;
}

export const DEFAULT_PREFS: StudyPrefs = { wake: 6 * 60, sleep: 22 * 60 + 30, prefer: "any", restDay: 6, maxPerDay: 4 * 60 };

const MEALS = [
  { start: 12 * 60 + 30, end: 13 * 60 + 30 }, // lunch
  { start: 18 * 60 + 30, end: 19 * 60 + 30 }, // supper
];
const UNIT = 30; // minutes
const BREAK = 15; // minutes between a session and anything else
const WEIGHT: Record<Difficulty, number> = { 1: 1, 2: 1.4, 3: 1.8 };

/**
 * Suggested study hours a week: about 1 hour per credit, up to 1.5 when the target needs a faster pace
 * than the student has managed so far. The student can always change it.
 */
export function suggestedWeeklyMinutes(totalCredits: number, requiredAverage?: number, currentPace?: number): number {
  const push = requiredAverage !== undefined && currentPace !== undefined ? Math.min(1, Math.max(0, requiredAverage - currentPace)) : 0;
  const perCredit = 60 + 30 * push;
  return Math.round((totalCredits * perCredit) / UNIT) * UNIT;
}

/** Minutes per course: a fair minimum for each, the rest by credits x difficulty, in 30-minute units. */
export function allocate(courses: CourseLoad[], weeklyMinutes: number): CourseAllocation[] {
  if (courses.length === 0) return [];
  const units = Math.max(0, Math.floor(weeklyMinutes / UNIT));
  const floorUnits = Math.min(2, Math.floor(units / courses.length)); // up to 1 hour each, guaranteed
  const alloc = courses.map(() => floorUnits);
  let left = units - floorUnits * courses.length;
  const w = courses.map((c) => c.credits * WEIGHT[c.difficulty]);
  const wSum = w.reduce((a, b) => a + b, 0) || 1;
  const share = w.map((x) => (x / wSum) * left);
  share.forEach((s, i) => (alloc[i]! += Math.floor(s)));
  left -= share.reduce((a, s) => a + Math.floor(s), 0);
  // largest remainders, then harder courses first
  const order = share
    .map((s, i) => ({ i, r: s - Math.floor(s) }))
    .sort((a, b) => b.r - a.r || courses[b.i]!.difficulty - courses[a.i]!.difficulty || a.i - b.i);
  for (let k = 0; k < left; k++) alloc[order[k % order.length]!.i]! += 1;
  return courses.map((c, i) => ({
    code: c.code,
    minutes: alloc[i]! * UNIT,
    placed: 0,
    difficulty: c.difficulty,
    reasons: c.reasons ?? [],
  }));
}

const overlaps = (a: TimeSlot, b: TimeSlot) => a.day === b.day && a.start < b.end && b.start < a.end;

function preferenceScore(start: number, prefer: StudyPrefs["prefer"]): number {
  // With no preference, favour ordinary hours: very early or very late only when the week is full.
  if (prefer === "any") return start < 7 * 60 ? 60 : start >= 21 * 60 ? 40 : 0;
  const band = start < 12 * 60 ? "morning" : start < 17 * 60 ? "afternoon" : "evening";
  return band === prefer ? 0 : 30;
}

export function buildWeek(input: {
  courses: CourseLoad[];
  lectures: Lecture[];
  commitments: Commitment[];
  prefs: StudyPrefs;
  weeklyMinutes: number;
}): WeekPlan {
  const { courses, lectures, commitments, prefs, weeklyMinutes } = input;
  const allocations = allocate(courses, weeklyMinutes);
  const blocks: StudyBlock[] = [];
  const busy: TimeSlot[] = [...lectures, ...commitments, ...[0, 1, 2, 3, 4, 5, 6].flatMap((day) => MEALS.map((m) => ({ day, ...m })))];
  const dayMinutes = new Array(7).fill(0) as number[];
  const remaining = new Map(allocations.map((a) => [a.code, a.minutes]));

  const free = (slot: TimeSlot) => {
    if (prefs.restDay === slot.day) return false;
    if (slot.start < prefs.wake || slot.end > prefs.sleep) return false;
    if (dayMinutes[slot.day]! + (slot.end - slot.start) > prefs.maxPerDay) return false;
    const padded = { day: slot.day, start: slot.start - BREAK, end: slot.end + BREAK };
    return !busy.some((b) => overlaps(padded, b)) && !blocks.some((b) => overlaps(padded, b));
  };
  const place = (code: string, slot: TimeSlot, kind: StudyBlock["kind"]) => {
    blocks.push({ id: `${code}-${slot.day}-${slot.start}`, code, kind, ...slot });
    dayMinutes[slot.day]! += slot.end - slot.start;
    remaining.set(code, (remaining.get(code) ?? 0) - (slot.end - slot.start));
  };

  // 1. Same-day review after each lecture (30 minutes; up to 2 a week per course).
  const reviewsPerCourse = new Map<string, number>();
  const sortedLectures = [...lectures].sort((a, b) => a.day - b.day || a.start - b.start);
  for (const lec of sortedLectures) {
    const code = lec.code;
    if ((remaining.get(code) ?? 0) < UNIT || (reviewsPerCourse.get(code) ?? 0) >= 2) continue;
    for (let start = Math.ceil((lec.end + BREAK) / UNIT) * UNIT; start + UNIT <= prefs.sleep; start += UNIT) {
      const slot = { day: lec.day, start, end: start + UNIT };
      if (free(slot)) {
        place(code, slot, "review");
        reviewsPerCourse.set(code, (reviewsPerCourse.get(code) ?? 0) + 1);
        break;
      }
    }
  }

  // 2. The rest in sessions of up to 60 minutes, harder and bigger courses placed first, spread out.
  const sessions: { code: string; len: number; difficulty: number }[] = [];
  for (const a of allocations) {
    let m = remaining.get(a.code) ?? 0;
    while (m > 0) {
      const len = Math.min(60, m);
      sessions.push({ code: a.code, len, difficulty: a.difficulty });
      m -= len;
    }
  }
  sessions.sort((x, y) => y.difficulty - x.difficulty || y.len - x.len || x.code.localeCompare(y.code));

  for (const s of sessions) {
    let best: { slot: TimeSlot; score: number } | null = null;
    for (let day = 0; day < 7; day++) {
      const sameCourse = blocks.filter((b) => b.day === day && b.code === s.code).length;
      const nearby = blocks.filter((b) => b.code === s.code && Math.abs(b.day - day) === 1).length;
      for (let start = Math.ceil(prefs.wake / UNIT) * UNIT; start + s.len <= prefs.sleep; start += UNIT) {
        const slot = { day, start, end: start + s.len };
        if (!free(slot)) continue;
        const score = sameCourse * 200 + nearby * 25 + dayMinutes[day]! / 4 + preferenceScore(start, prefs.prefer) + start / 1000;
        if (!best || score < best.score) best = { slot, score };
      }
    }
    if (best) place(s.code, best.slot, "study");
  }

  for (const a of allocations) a.placed = a.minutes - Math.max(0, remaining.get(a.code) ?? 0);
  blocks.sort((a, b) => a.day - b.day || a.start - b.start);
  return {
    blocks,
    allocations,
    totalMinutes: allocations.reduce((s, a) => s + a.minutes, 0),
    placedMinutes: allocations.reduce((s, a) => s + a.placed, 0),
  };
}

/** "8:30" -> 510. Returns null for anything that is not a valid time of day. */
export function parseTime(t: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** 510 -> "8:30". */
export function formatTime(min: number): string {
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
}

export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
