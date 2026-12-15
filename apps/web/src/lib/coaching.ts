import {
  computeBadges,
  courseOutlook,
  gradeBand,
  weekKey,
  weeklyStreak,
  type Badge,
  type CourseLoad,
  type Difficulty,
  type SemesterReview,
  type WeekRecord,
} from "@aimr/engine";
import { RULES, semesterLabel, summarise, toResults } from "./academic";
import type { CurrentCourse, Extras, Profile, StoredCourse } from "./store";

const prefixOf = (code: string) => code.trim().toUpperCase().match(/^[A-Z]+/)?.[0] ?? code;

/** aimR's suggested difficulty for a course this semester, with the reasons shown to the student. */
export function suggestDifficulty(course: CurrentCourse, past: StoredCourse[]): { difficulty: Difficulty; reasons: string[] } {
  const reasons: string[] = [];
  const same = past.filter((c) => prefixOf(c.code) === prefixOf(course.code));
  let d: Difficulty = 2;
  if (same.length) {
    const pts = same.reduce((s, c) => s + c.credits * gradeBand(RULES, c.grade).points10, 0);
    const cr = same.reduce((s, c) => s + c.credits, 0);
    const avg = pts / 10 / cr;
    d = avg < 2.5 ? 3 : avg < 3.3 ? 2 : 1;
    reasons.push(`Your ${prefixOf(course.code)} grades average ${avg.toFixed(2)}`);
  } else {
    reasons.push(`No past ${prefixOf(course.code)} results yet`);
  }
  if ((course.caAssessed ?? 0) > 0) {
    const o = courseOutlook(RULES, {
      caEarned: course.caEarned ?? 0,
      caAssessed: course.caAssessed!,
      caWeight: RULES.caSplit.ca,
      examWeight: RULES.caSplit.exam,
      targetGrade: course.targetGrade ?? "A",
    });
    if (o.status === "at-risk" || o.status === "off-track") {
      d = Math.min(3, d + 1) as Difficulty;
      reasons.push(`CA is ${o.status === "at-risk" ? "at risk" : "off track"} for your aimed grade`);
    }
  }
  if (course.credits >= 3) reasons.push(`${course.credits} credits`);
  return { difficulty: d, reasons };
}

export function courseLoads(current: CurrentCourse[], past: StoredCourse[], overrides: Record<string, Difficulty>): CourseLoad[] {
  return current.map((c) => {
    const s = suggestDifficulty(c, past);
    const own = overrides[c.code];
    return {
      code: c.code,
      credits: c.credits,
      difficulty: own ?? s.difficulty,
      reasons: own ? [`You rated it ${["", "easy", "medium", "hard"][own]}`, ...s.reasons] : s.reasons,
    };
  });
}

/* ---------- Review tips ---------- */

export const REFLECTION_CHOICES = [
  { id: "time", label: "Not enough time" },
  { id: "difficult", label: "Courses were hard" },
  { id: "exams", label: "Exams went badly" },
  { id: "health", label: "Health" },
  { id: "personal", label: "Personal or money issues" },
  { id: "clash", label: "Exams close together" },
] as const;

export interface Tip {
  title: string;
  text: string;
  href?: string;
}

/** 2-4 next steps matched to what happened. Encouraging, specific, never blaming. */
export function reviewTips(r: SemesterReview, ca: Record<string, number>, reflection: string[]): Tip[] {
  const tips: Tip[] = [];
  const worst = r.costliest[0];
  if (worst && worst.lost100 >= 300) {
    tips.push({
      title: `Start ${prefixOf(worst.code)} early next semester`,
      text: `${worst.code} cost the most points. Begin past questions and practice by week 3 instead of before exams.`,
    });
  }
  const examGap = r.courses.find((c) => (ca[c.code] ?? 0) >= 70 && gradeBand(RULES, c.grade).points10 <= 25);
  if (examGap) {
    tips.push({
      title: "Your exams lagged behind your CA",
      text: `Your CA in ${examGap.code} was strong (${ca[examGap.code]}%) but the final grade was ${examGap.grade}. Practise past papers under timed, exam-like conditions.`,
    });
  }
  const weakCa = r.courses.find((c) => ca[c.code] !== undefined && ca[c.code]! < 55);
  if (weakCa) {
    tips.push({
      title: "Keep up from week one",
      text: `${weakCa.code}'s CA was ${ca[weakCa.code]}%, so the course slipped early. Enter CA marks as they come in and aimR will warn you sooner.`,
    });
  }
  const weakest = r.patterns.at(-1);
  if (weakest && r.patterns.length > 1 && weakest.average < 2.8) {
    tips.push({
      title: `${weakest.prefix} needs extra time`,
      text: `${weakest.prefix} courses average ${weakest.average.toFixed(2)} so far, your toughest subject. Your study timetable gives them more hours.`,
      href: "/coach",
    });
  }
  if (reflection.includes("time")) tips.push({ title: "Plan your week", text: "Build a study timetable around your lectures so study time is protected, not left over.", href: "/coach/setup" });
  if (reflection.includes("difficult"))
    tips.push({ title: "Get help early", text: "Visit lecturers in their office hours and join or start a study group for your hardest course." });
  if (reflection.includes("clash")) tips.push({ title: "Revise earlier", text: "When exams are close together, start revising the later ones before the first exam." });
  if (r.met && tips.length === 0) tips.push({ title: "Keep doing what worked", text: "Your approach this semester paid off. Keep the same habits and build a buffer." });
  if (tips.length === 0)
    tips.push({ title: "Small changes add up", text: "Raising one or two courses by a grade is usually enough to reach your target. Pick the course you'll focus on first." });
  return tips.slice(0, 4);
}

/** Should the review show the wellbeing note (FR-8.7)? */
export const needsCare = (reflection: string[]) => reflection.includes("health") || reflection.includes("personal");

/* ---------- Streak and badges ---------- */

export function isPaused(week: string, pauses: Extras["pauses"]): boolean {
  return pauses.some((p) => week >= p.from && (p.to === null || week < p.to));
}

export function streakFor(extras: Extras, now = new Date()) {
  const current = weekKey(now);
  const weeks: WeekRecord[] = Object.keys(extras.weekLog)
    .sort()
    .map((key) => {
      const log = extras.weekLog[key]!;
      const answers = Object.values(extras.checkins[key] ?? {});
      return {
        key,
        semester: log.semester,
        planned: log.planned,
        done: answers.filter((a) => a === "done").length,
        partly: answers.filter((a) => a === "partly").length,
        paused: isPaused(key, extras.pauses),
      };
    });
  return { ...weeklyStreak(weeks, current), currentKey: current, paused: isPaused(current, extras.pauses) };
}

export function badgesFor(p: Profile, courses: StoredCourse[], current: CurrentCourse[], target100: number | null, extras: Extras): Badge[] {
  const s = summarise(p, courses, current, target100, {});
  const turnarounds: { prefix: string; before: number; now: number }[] = [];
  const seen = new Set<string>();
  // a subject that went up by 0.5+ in a later semester compared with everything before it
  for (const sem of s.semesters) {
    const before = toResults(courses.filter((c) => c.semester < sem.index));
    const now = toResults(sem.courses);
    for (const pre of new Set(now.map((c) => prefixOf(c.code)))) {
      const avg = (list: typeof now) => {
        const l = list.filter((c) => prefixOf(c.code) === pre);
        const cr = l.reduce((a, c) => a + c.credits, 0);
        return cr ? l.reduce((a, c) => a + c.credits * gradeBand(RULES, c.grade).points10, 0) / 10 / cr : null;
      };
      const b = avg(before);
      const n = avg(now);
      if (b !== null && n !== null && n - b >= 0.5 && !seen.has(pre)) {
        seen.add(pre);
        turnarounds.push({ prefix: pre, before: b, now: n });
      }
    }
  }
  const allOnTrack =
    current.length > 0 &&
    current.every((c) => {
      if (!(c.caAssessed ?? 0)) return false;
      const o = courseOutlook(RULES, {
        caEarned: c.caEarned ?? 0,
        caAssessed: c.caAssessed!,
        caWeight: RULES.caSplit.ca,
        examWeight: RULES.caSplit.exam,
        targetGrade: c.targetGrade ?? "A",
      });
      return o.status === "on-track" || o.status === "secured";
    });
  return computeBadges({
    hasResults: s.record.credits > 0,
    hasTarget: target100 !== null,
    hasTimetable: (extras.timetable?.lectures.length ?? 0) > 0,
    reviewedSemester: extras.reviewed,
    semesters: s.semesters.map((x) => ({ index: x.index, label: semesterLabel(p, x.index), tally: x.tally, target100: extras.semesterTargets[x.index] })),
    turnarounds,
    cgpa: s.record,
    bestStreak: streakFor(extras).best,
    allCoursesOnTrack: allOnTrack,
  });
}
