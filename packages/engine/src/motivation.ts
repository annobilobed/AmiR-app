import { atLeast, gpaOf, type Tally } from "./record";

/*
 * Streaks and badges, designed for real student life: weekly (not daily) streaks, a forgiven rest
 * week each semester, pauses for vacations, strikes or emergencies, and badges that reward effort and
 * growth as much as top grades. Nothing is ever taken away, and nothing is compared between students.
 */

/* ---------- Weeks ---------- */

/** ISO week key, e.g. "2026-W51", for a date (weeks start on Monday). */
export function weekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day); // Thursday of this week decides the year
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** Monday 00:00 (local) of the week containing the date. */
export function weekStart(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

/* ---------- Weekly streak ---------- */

export interface WeekRecord {
  key: string;
  /** Which semester the week belongs to (a rest week is forgiven once per semester). */
  semester: number;
  planned: number;
  done: number;
  partly: number;
  /** Vacation, strike, illness...: the week neither counts nor breaks the streak. */
  paused: boolean;
}

/** A week counts when done + half of partly reaches 60% of planned sessions. */
export function weekMet(w: WeekRecord, goal = 0.6): boolean {
  return w.planned > 0 && w.done + w.partly / 2 >= goal * w.planned;
}

export interface StreakResult {
  current: number;
  best: number;
  /** True if this semester's rest week has already been used. */
  restUsed: boolean;
}

/**
 * Weeks in order, oldest first. The last entry may be the week in progress (currentKey): it adds to
 * the streak once met, but cannot break it before the week is over.
 */
export function weeklyStreak(weeks: WeekRecord[], currentKey: string): StreakResult {
  let current = 0;
  let best = 0;
  const restUsedBy = new Set<number>();
  for (const w of weeks) {
    if (w.paused || w.planned === 0) continue;
    if (weekMet(w)) {
      current += 1;
      best = Math.max(best, current);
    } else if (w.key === currentKey) {
      // still in progress: no change
    } else if (!restUsedBy.has(w.semester) && current > 0) {
      restUsedBy.add(w.semester); // forgiven rest week: keeps the streak, does not add to it
    } else {
      current = 0;
    }
  }
  const lastSemester = weeks.length ? weeks[weeks.length - 1]!.semester : -1;
  return { current, best, restUsed: restUsedBy.has(lastSemester) };
}

/* ---------- Badges ---------- */

export type BadgeGroup = "start" | "consistency" | "growth" | "target";

export interface Badge {
  id: string;
  group: BadgeGroup;
  title: string;
  /** How to earn it. */
  how: string;
  earned: boolean;
  /** What earned it, in the student's own numbers. */
  detail?: string;
  /** Progress towards it, 0-1, for badges not yet earned. */
  progress?: number;
}

export interface SemesterOutcome {
  index: number;
  label: string;
  tally: Tally;
  /** The semester's GPA target at the time it was finished (x100), when there was one. */
  target100?: number;
}

export interface BadgeInput {
  hasResults: boolean;
  hasTarget: boolean;
  hasTimetable: boolean;
  reviewedSemester: boolean;
  semesters: SemesterOutcome[];
  /** Subject turnarounds found by semester reviews: prefix and grade averages before/after. */
  turnarounds: { prefix: string; before: number; now: number }[];
  cgpa: Tally;
  bestStreak: number;
  allCoursesOnTrack: boolean;
}

const f2 = (n: number) => n.toFixed(2);

export function computeBadges(i: BadgeInput): Badge[] {
  const sems = i.semesters.filter((s) => s.tally.credits > 0);
  const met = sems.filter((s) => s.target100 !== undefined && atLeast(s.tally, s.target100));
  const beatBy = sems.find((s) => s.target100 !== undefined && gpaOf(s.tally) * 100 - s.target100 >= 20);
  const ups = sems.slice(1).filter((s, k) => gpaOf(s.tally) > gpaOf(sems[k]!.tally));
  const firstUp = ups[0];
  const prevOfUp = firstUp ? sems[sems.indexOf(firstUp) - 1] : undefined;

  // Comeback: a semester clearly below its target (0.3+), followed later by one that met its target
  // or rose by 0.5 or more.
  let comeback: string | undefined;
  sems.forEach((s, k) => {
    if (comeback || s.target100 === undefined || s.target100 / 100 - gpaOf(s.tally) < 0.3) return;
    const later = sems.slice(k + 1).find((n) => (n.target100 !== undefined && atLeast(n.tally, n.target100)) || gpaOf(n.tally) - gpaOf(s.tally) >= 0.5);
    if (later) comeback = `${f2(gpaOf(s.tally))} in ${s.label}, then ${f2(gpaOf(later.tally))} in ${later.label}`;
  });

  const streak = (n: number, id: string): Badge => ({
    id,
    group: "consistency",
    title: `${n}-week streak`,
    how: `Meet your weekly study goal ${n} weeks in a row.`,
    earned: i.bestStreak >= n,
    ...(i.bestStreak >= n ? { detail: `Best streak: ${i.bestStreak} weeks` } : { progress: i.bestStreak / n }),
  });

  return [
    { id: "results-in", group: "start", title: "Results in", how: "Add your results.", earned: i.hasResults },
    { id: "target-set", group: "start", title: "Target set", how: "Choose the class of degree you're aiming for.", earned: i.hasTarget },
    { id: "plan-ready", group: "start", title: "Week planned", how: "Build your study timetable.", earned: i.hasTimetable },
    { id: "reflector", group: "start", title: "Looked back", how: "Read a semester review.", earned: i.reviewedSemester },
    streak(4, "streak-4"),
    streak(8, "streak-8"),
    streak(12, "streak-12"),
    {
      id: "moved-up",
      group: "growth",
      title: "Moved up",
      how: "Raise your GPA from one semester to the next.",
      earned: Boolean(firstUp),
      ...(firstUp && prevOfUp ? { detail: `${f2(gpaOf(prevOfUp.tally))} → ${f2(gpaOf(firstUp.tally))} (${firstUp.label})` } : {}),
    },
    {
      id: "turnaround",
      group: "growth",
      title: "Subject turnaround",
      how: "Do clearly better in a subject than before (0.5 or more).",
      earned: i.turnarounds.length > 0,
      ...(i.turnarounds[0] ? { detail: `${i.turnarounds[0].prefix}: ${f2(i.turnarounds[0].before)} → ${f2(i.turnarounds[0].now)}` } : {}),
    },
    {
      id: "comeback",
      group: "growth",
      title: "Comeback",
      how: "Bounce back after a tough semester.",
      earned: Boolean(comeback),
      ...(comeback ? { detail: comeback } : {}),
    },
    {
      id: "target-met",
      group: "target",
      title: "Target met",
      how: "Meet a semester target.",
      earned: met.length > 0,
      ...(met[0] ? { detail: `${f2(gpaOf(met[0].tally))} against ${f2(met[0].target100! / 100)} (${met[0].label})` } : {}),
    },
    {
      id: "beat-by-020",
      group: "target",
      title: "Beat it by 0.2",
      how: "Beat a semester target by 0.20 or more.",
      earned: Boolean(beatBy),
      ...(beatBy ? { detail: `${f2(gpaOf(beatBy.tally))} against ${f2(beatBy.target100! / 100)}` } : {}),
    },
    {
      id: "on-track",
      group: "target",
      title: "On track everywhere",
      how: "Have every course on track or secured from your CA marks.",
      earned: i.allCoursesOnTrack,
    },
    {
      id: "first-class-pace",
      group: "target",
      title: "First Class pace",
      how: "Hold a CGPA of 3.60 or more after two or more semesters.",
      earned: sems.length >= 2 && atLeast(i.cgpa, 360),
      ...(sems.length >= 2 && atLeast(i.cgpa, 360) ? { detail: `CGPA ${f2(gpaOf(i.cgpa))}` } : {}),
    },
  ];
}
