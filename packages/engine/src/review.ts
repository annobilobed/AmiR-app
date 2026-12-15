import { atLeast, formatGpa, gpaOf, tally, type CourseResult, type Tally } from "./record";
import { gradeBand, type RuleSet } from "./rules";

/*
 * Semester review: what went well, where the points went, and the smallest changes that would have
 * reached the target. Pure and deterministic like the rest of the engine; the app turns it into words.
 * All points are x100 (a 3-credit slip from A to B+ costs 3 x 50 = 150, shown as 1.50).
 */

export type ReviewTone = "beat" | "close" | "under" | "far";

export interface CourseReview {
  code: string;
  credits: number;
  grade: string;
  /** Points lost against a straight A (x100). */
  lost100: number;
  /** Points above (+) or below (-) what the semester target needed from this course (x100). */
  vsTarget100: number;
  /** The grade the student aimed for in this course, when they set one. */
  aimed?: string;
  metAim?: boolean;
}

export interface SubjectPattern {
  prefix: string;
  courses: number;
  /** Average grade point of the subject across all semesters (decimal). */
  average: number;
}

export interface SemesterReview {
  tally: Tally;
  gpa: string;
  target100?: number;
  met: boolean;
  /** Target minus GPA (decimal), 0 when met. */
  gap: number;
  tone: ReviewTone;
  courses: CourseReview[];
  /** Courses that did best against the target or the student's aim, best first. */
  strengths: CourseReview[];
  /** Courses that cost the most against the target, biggest first. */
  costliest: CourseReview[];
  /** Fewest one-step grade raises that would have reached the target; null if even straight A's could not. */
  whatIf: { code: string; from: string; to: string }[] | null;
  previous?: { gpa: string; change: number };
  /** Subjects (course-code prefixes) with 2+ courses so far, strongest first. */
  patterns: SubjectPattern[];
  /** Subjects that went clearly better this semester than before (by 0.5 or more). */
  turnarounds: { prefix: string; before: number; now: number }[];
}

const prefixOf = (code: string) => (code.trim().toUpperCase().match(/^[A-Z]+/)?.[0] ?? code.trim().toUpperCase());

export function reviewSemester(
  rules: RuleSet,
  input: {
    /** The semester's courses. */
    courses: CourseResult[];
    /** Everything before this semester (for patterns and comparison). */
    earlier: CourseResult[];
    /** Semester GPA target x100, if the student had one. */
    target100?: number;
    /** Grades the student aimed for, by course code. */
    aimed?: Record<string, string>;
  },
): SemesterReview {
  const { courses, earlier, target100, aimed } = input;
  const max10 = rules.maxPoints10;
  const sem = tally(courses, { ...rules, resitRule: "both" });
  const counted = courses.filter((c) => !c.excluded && c.credits > 0);
  const met = target100 === undefined ? true : sem.credits > 0 && atLeast(sem, target100);
  const gap = target100 === undefined || met ? 0 : Math.max(0, target100 / 100 - gpaOf(sem));
  const tone: ReviewTone = met ? "beat" : gap <= 0.15 ? "close" : gap < 0.6 ? "under" : "far";

  const reviews: CourseReview[] = counted.map((c) => {
    const gp10 = gradeBand(rules, c.grade).points10;
    const a = aimed?.[c.code];
    return {
      code: c.code,
      credits: c.credits,
      grade: gradeBand(rules, c.grade).grade,
      lost100: c.credits * (max10 - gp10) * 10,
      vsTarget100: target100 === undefined ? 0 : c.credits * (gp10 * 10 - target100),
      ...(a ? { aimed: a, metAim: gp10 >= gradeBand(rules, a).points10 } : {}),
    };
  });

  const strengths = reviews
    .filter((r) => r.metAim === true || (r.aimed === undefined && (target100 === undefined ? r.lost100 === 0 : r.vsTarget100 >= 0)))
    .sort((a, b) => b.vsTarget100 - a.vsTarget100 || a.lost100 - b.lost100 || b.credits - a.credits);
  const costliest = reviews
    .filter((r) => (target100 === undefined ? r.lost100 > 0 : r.vsTarget100 < 0) || r.metAim === false)
    .sort((a, b) => a.vsTarget100 - b.vsTarget100 || b.lost100 - a.lost100);

  // What-if: raise grades one step at a time, each time choosing the raise that adds the most points
  // (a step in a bigger course first), until the target is met. Greedy is optimal here because every
  // step only adds points and we want the fewest steps.
  let whatIf: SemesterReview["whatIf"] = met || target100 === undefined ? [] : null;
  if (!met && target100 !== undefined) {
    const order = rules.grades.filter((g) => g.pass || g.points10 === 0); // all grades, highest first
    const idx = counted.map((c) => order.findIndex((g) => g.grade === gradeBand(rules, c.grade).grade));
    const needed = target100 * sem.credits; // points100
    let points = sem.points10 * 10;
    const steps: { code: string; from: string; to: string }[] = [];
    const start = [...idx];
    while (points < needed) {
      let best = -1;
      let bestGain = 0;
      idx.forEach((gi, i) => {
        if (gi <= 0) return;
        const gain = counted[i]!.credits * (order[gi - 1]!.points10 - order[gi]!.points10) * 10;
        if (gain > bestGain) {
          bestGain = gain;
          best = i;
        }
      });
      if (best === -1) break;
      idx[best]! -= 1;
      points += bestGain;
    }
    if (points >= needed) {
      counted.forEach((c, i) => {
        if (idx[i] !== start[i]) steps.push({ code: c.code, from: order[start[i]!]!.grade, to: order[idx[i]!]!.grade });
      });
      whatIf = steps;
    }
  }

  const earlierCounted = earlier.filter((c) => !c.excluded && c.credits > 0);
  const lastSem = Math.max(-1, ...earlierCounted.map((c) => c.semester));
  const prevCourses = earlierCounted.filter((c) => c.semester === lastSem);
  const prev = prevCourses.length ? tally(prevCourses, { ...rules, resitRule: "both" }) : undefined;

  const avgBy = (list: CourseResult[]) => {
    const m = new Map<string, { pts: number; cr: number; n: number }>();
    for (const c of list) {
      const k = prefixOf(c.code);
      const e = m.get(k) ?? { pts: 0, cr: 0, n: 0 };
      e.pts += c.credits * gradeBand(rules, c.grade).points10;
      e.cr += c.credits;
      e.n += 1;
      m.set(k, e);
    }
    return m;
  };
  const all = avgBy([...earlierCounted, ...counted]);
  const patterns: SubjectPattern[] = [...all.entries()]
    .filter(([, e]) => e.n >= 2)
    .map(([prefix, e]) => ({ prefix, courses: e.n, average: e.pts / 10 / e.cr }))
    .sort((a, b) => b.average - a.average || b.courses - a.courses);

  const before = avgBy(earlierCounted);
  const now = avgBy(counted);
  const turnarounds = [...now.entries()]
    .filter(([k]) => before.has(k))
    .map(([prefix, e]) => ({ prefix, before: before.get(prefix)!.pts / 10 / before.get(prefix)!.cr, now: e.pts / 10 / e.cr }))
    .filter((t) => t.now - t.before >= 0.5)
    .sort((a, b) => b.now - b.before - (a.now - a.before));

  return {
    tally: sem,
    gpa: formatGpa(sem),
    ...(target100 !== undefined ? { target100 } : {}),
    met,
    gap,
    tone,
    courses: reviews,
    strengths,
    costliest,
    whatIf,
    ...(prev ? { previous: { gpa: formatGpa(prev), change: gpaOf(sem) - gpaOf(prev) } } : {}),
    patterns,
    turnarounds,
  };
}
