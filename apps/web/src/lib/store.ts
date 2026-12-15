"use client";

import type { Commitment, Difficulty, Lecture, StudyPrefs } from "@aimr/engine";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { useSyncExternalStore } from "react";

export interface Profile {
  name: string;
  university: "ucc";
  programme: string;
  /** Level the student entered at (100 for regular entry, 200 or 300 for direct entry / top-up). */
  entryLevel: number;
  programmeYears: number;
  currentLevel: number;
  currentSemester: 1 | 2;
  /** Typical credits per semester, used for semesters with no registered courses yet. */
  creditsPerSemester: number;
}

export interface StoredCourse {
  id: string;
  /** 0-based semester index counted from the student's entry semester. */
  semester: number;
  code: string;
  credits: number;
  grade: string;
  excluded?: boolean;
}

export interface CurrentCourse {
  id: string;
  code: string;
  credits: number;
  /** Grade the student is aiming for in this course. */
  targetGrade?: string;
  /** CA marks earned so far, and how many CA marks have been assessed so far (out of the CA weight). */
  caEarned?: number;
  caAssessed?: number;
}

export type CheckIn = "done" | "partly" | "skipped";

export interface Timetable {
  lectures: Lecture[];
  commitments: Commitment[];
  prefs: StudyPrefs;
  /** Study minutes a week the student chose; null = aimR's suggestion. */
  weeklyMinutes: number | null;
  /** The student's own easy/medium/hard rating per course code (overrides aimR's suggestion). */
  difficulty: Record<string, Difficulty>;
}

/** Everything beyond results and targets: history for reviews, the timetable, check-ins, pauses. */
export interface Extras {
  /** Each finished semester's GPA target at the time it finished (x100). */
  semesterTargets: Record<number, number>;
  /** Grades the student aimed for, per finished semester and course code. */
  aimed: Record<number, Record<string, string>>;
  /** CA performance (% of CA marks assessed) per finished semester and course code. */
  caPercent: Record<number, Record<string, number>>;
  /** "What got in the way?" answers per finished semester. */
  reflections: Record<number, string[]>;
  reviewed: boolean;
  timetable: Timetable | null;
  /** Check-ins: week key ("2026-W51") -> study block id -> answer. */
  checkins: Record<string, Record<string, CheckIn>>;
  /** Planned sessions per week, recorded when the student sees that week's plan. */
  weekLog: Record<string, { planned: number; semester: number }>;
  /** Paused stretches (vacation, strikes, emergencies), as week keys; `to` null = still paused. */
  pauses: { from: string; to: string | null }[];
}

export const emptyExtras: Extras = {
  semesterTargets: {},
  aimed: {},
  caPercent: {},
  reflections: {},
  reviewed: false,
  timetable: null,
  checkins: {},
  weekLog: {},
  pauses: [],
};

/** The part of the state that is saved to the student's account. */
export interface SyncedData {
  profile: Profile | null;
  courses: StoredCourse[];
  currentCourses: CurrentCourse[];
  target100: number | null;
  overrides: Record<number, number>;
  /** Credit hours the student plans for a future semester, keyed by semester index. */
  plannedCredits: Record<number, number>;
  extras: Extras;
}

interface AimrState extends SyncedData {
  /** When the data last changed on this device (ms). */
  updatedAt: number;
  /** The updatedAt that was last saved to, or loaded from, the account. null = never synced. */
  syncedAt: number | null;
  /** Results day: Home turns gold until this time (end of the day the student beat their target). */
  celebrateUntil: number | null;
  /** The semester (index) whose result earned the gold. Gold shows only while it is the latest one finished. */
  celebrateSemester: number | null;
  /** Replaces the data with what the account holds (sign-in on a new phone, or newer elsewhere). */
  applySynced: (data: SyncedData, at: number) => void;
  markSynced: (at: number) => void;
  courses: StoredCourse[];
  currentCourses: CurrentCourse[];
  /** CGPA target x100, e.g. 360. */
  target100: number | null;
  /** Semester-target overrides x100, keyed by semester index. */
  overrides: Record<number, number>;
  setProfile: (p: Profile) => void;
  upsertCourse: (c: StoredCourse) => void;
  removeCourse: (id: string) => void;
  setCurrentCourses: (c: CurrentCourse[]) => void;
  updateCurrentCourse: (id: string, patch: Partial<CurrentCourse>) => void;
  /** Results day: saves final grades as results and moves the student to the next semester. */
  finishSemester: (semester: number, grades: Record<string, string>, beatTarget?: boolean, target100?: number) => void;
  setTarget: (t: number | null) => void;
  setOverride: (semester: number, t: number | null) => void;
  /** Sets (or with null, clears) the credit hours planned for a semester. */
  setPlannedCredits: (semester: number, credits: number | null) => void;
  /** The current semester is over and its results are entered: move to the next semester. */
  advanceSemester: (beatTarget?: boolean, target100?: number) => void;
  setTimetable: (t: Timetable) => void;
  checkIn: (week: string, blockId: string, answer: CheckIn | null) => void;
  logWeek: (week: string, planned: number, semester: number) => void;
  pause: (week: string) => void;
  resume: (week: string) => void;
  setReflection: (semester: number, answers: string[]) => void;
  markReviewed: () => void;
  reset: () => void;
}

const initial: SyncedData = { profile: null, courses: [], currentCourses: [], target100: null, overrides: {}, plannedCredits: {}, extras: emptyExtras };

function recordSemester(
  e: Extras,
  index: number,
  target100: number | undefined,
  aimed: Record<string, string>,
  ca: Record<string, number>,
): Extras {
  return {
    ...e,
    semesterTargets: target100 === undefined ? e.semesterTargets : { ...e.semesterTargets, [index]: target100 },
    aimed: Object.keys(aimed).length ? { ...e.aimed, [index]: aimed } : e.aimed,
    caPercent: Object.keys(ca).length ? { ...e.caPercent, [index]: ca } : e.caPercent,
  };
}

function nextSemester(p: Profile): Profile {
  return p.currentSemester === 1 ? { ...p, currentSemester: 2 } : { ...p, currentSemester: 1, currentLevel: p.currentLevel + 100 };
}

function endOfToday(): number {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

/** True on the day a student beat their semester target: the gradient turns gold. */
export function useCelebrating(): boolean {
  const until = useAimr((s) => s.celebrateUntil);
  const sem = useAimr((s) => s.celebrateSemester);
  const profile = useAimr((s) => s.profile);
  // The gold belongs to one semester's result: the one finished most recently.
  const latestFinished = profile ? ((profile.currentLevel - profile.entryLevel) / 100) * 2 + (profile.currentSemester - 1) - 1 : -1;
  const valid = until !== null && sem !== null && sem === latestFinished;
  return useSyncExternalStore(
    (notify) => {
      // Re-check at the moment the celebration ends (midnight), so the card turns back by itself.
      if (!valid || until <= Date.now()) return () => {};
      const t = setTimeout(notify, until - Date.now() + 50);
      return () => clearTimeout(t);
    },
    () => valid && until > Date.now(),
    () => false,
  );
}

export function pickSynced(s: SyncedData): SyncedData {
  return {
    profile: s.profile,
    courses: s.courses,
    currentCourses: s.currentCourses,
    target100: s.target100,
    overrides: s.overrides,
    plannedCredits: s.plannedCredits ?? {},
    extras: { ...emptyExtras, ...(s.extras ?? {}) },
  };
}

export const useAimr = create<AimrState>()(
  persist(
    (rawSet) => {
      // Every change to the data stamps updatedAt, so sync knows what is new on this device.
      const set: typeof rawSet = (partial) =>
        rawSet((s) => {
          const patch = typeof partial === "function" ? partial(s) : partial;
          // Nothing changed: keep the same state, so nothing re-renders or re-syncs.
          if (!patch || Object.keys(patch).length === 0) return s;
          return { ...patch, updatedAt: Date.now() };
        });
      return {
      ...initial,
      updatedAt: 0,
      syncedAt: null,
      celebrateUntil: null,
      celebrateSemester: null,
      applySynced: (data, at) => rawSet({ ...pickSynced(data), updatedAt: at, syncedAt: at }),
      markSynced: (at) => rawSet({ syncedAt: at }),
      setProfile: (profile) => set({ profile }),
      upsertCourse: (c) =>
        set((s) => {
          const i = s.courses.findIndex((x) => x.id === c.id);
          const courses = [...s.courses];
          if (i === -1) courses.push(c);
          else courses[i] = c;
          return { courses };
        }),
      removeCourse: (id) => set((s) => ({ courses: s.courses.filter((c) => c.id !== id) })),
      setCurrentCourses: (currentCourses) => set({ currentCourses }),
      updateCurrentCourse: (id, patch) =>
        set((s) => ({ currentCourses: s.currentCourses.map((c) => (c.id === id ? { ...c, ...patch } : c)) })),
      finishSemester: (semester, grades, beatTarget = false, target100) =>
        set((s) => {
          if (!s.profile) return {};
          const aimed = Object.fromEntries(s.currentCourses.filter((c) => c.targetGrade).map((c) => [c.code, c.targetGrade!]));
          const ca = Object.fromEntries(
            s.currentCourses.filter((c) => (c.caAssessed ?? 0) > 0).map((c) => [c.code, Math.round(((c.caEarned ?? 0) / c.caAssessed!) * 100)]),
          );
          const added: StoredCourse[] = s.currentCourses
            .filter((c) => grades[c.id])
            .map((c) => ({ id: newId(), semester, code: c.code, credits: c.credits, grade: grades[c.id]! }));
          const next = nextSemester(s.profile);
          const overrides = { ...s.overrides };
          delete overrides[semester];
          const plannedCredits = { ...s.plannedCredits };
          delete plannedCredits[semester];
          return {
            courses: [...s.courses.filter((c) => c.semester !== semester), ...added],
            currentCourses: [],
            overrides,
            plannedCredits,
            profile: next,
            celebrateUntil: beatTarget ? endOfToday() : null,
            celebrateSemester: beatTarget ? semester : null,
            extras: recordSemester(s.extras, semester, target100, aimed, ca),
          };
        }),
      setTarget: (target100) => set({ target100, overrides: {} }),
      setPlannedCredits: (semester, credits) =>
        set((s) => {
          const plannedCredits = { ...s.plannedCredits };
          if (credits === null) delete plannedCredits[semester];
          else plannedCredits[semester] = credits;
          return { plannedCredits };
        }),
      advanceSemester: (beatTarget = false, target100) =>
        set((s) => {
          if (!s.profile) return {};
          const p = s.profile;
          const index = ((p.currentLevel - p.entryLevel) / 100) * 2 + (p.currentSemester - 1);
          const overrides = { ...s.overrides };
          delete overrides[index];
          const plannedCredits = { ...s.plannedCredits };
          delete plannedCredits[index];
          // This semester's registered courses and CA marks belong to the semester that just ended.
          const aimed = Object.fromEntries(s.currentCourses.filter((c) => c.targetGrade).map((c) => [c.code, c.targetGrade!]));
          const ca = Object.fromEntries(
            s.currentCourses.filter((c) => (c.caAssessed ?? 0) > 0).map((c) => [c.code, Math.round(((c.caEarned ?? 0) / c.caAssessed!) * 100)]),
          );
          return {
            extras: recordSemester(s.extras, index, target100, aimed, ca),
            profile: nextSemester(p),
            currentCourses: [],
            overrides,
            plannedCredits,
            // Gold only for the semester just finished, and only if it met its target.
            celebrateUntil: beatTarget ? endOfToday() : null,
            celebrateSemester: beatTarget ? index : null,
          };
        }),
      setTimetable: (timetable) => set((s) => ({ extras: { ...s.extras, timetable } })),
      checkIn: (week, blockId, answer) =>
        set((s) => {
          const weekMap = { ...(s.extras.checkins[week] ?? {}) };
          if (answer === null) delete weekMap[blockId];
          else weekMap[blockId] = answer;
          return { extras: { ...s.extras, checkins: { ...s.extras.checkins, [week]: weekMap } } };
        }),
      logWeek: (week, planned, semester) =>
        set((s) => {
          const prev = s.extras.weekLog[week];
          if (prev && prev.planned === planned && prev.semester === semester) return {};
          return { extras: { ...s.extras, weekLog: { ...s.extras.weekLog, [week]: { planned, semester } } } };
        }),
      pause: (week) =>
        set((s) => (s.extras.pauses.some((x) => x.to === null) ? {} : { extras: { ...s.extras, pauses: [...s.extras.pauses, { from: week, to: null }] } })),
      resume: (week) =>
        set((s) => ({ extras: { ...s.extras, pauses: s.extras.pauses.map((x) => (x.to === null ? { ...x, to: week } : x)) } })),
      setReflection: (semester, answers) =>
        set((s) => ({ extras: { ...s.extras, reflections: { ...s.extras.reflections, [semester]: answers } } })),
      markReviewed: () => set((s) => (s.extras.reviewed ? {} : { extras: { ...s.extras, reviewed: true } })),
      setOverride: (semester, t) =>
        set((s) => {
          const overrides = { ...s.overrides };
          if (t === null) delete overrides[semester];
          else overrides[semester] = t;
          return { overrides };
        }),
      reset: () => rawSet({ ...initial, updatedAt: Date.now(), syncedAt: null, celebrateUntil: null, celebrateSemester: null }),
      };
    },
    {
      name: "aimr",
      version: 4,
      storage: createJSONStorage(() => localStorage),
      migrate: (old, version) => {
        const s = old as Partial<AimrState>;
        let m = { ...s } as AimrState;
        if (version < 2) m = { ...m, updatedAt: Date.now(), syncedAt: null };
        if (version < 3) m = { ...m, plannedCredits: m.plannedCredits ?? {} };
        if (version < 4) m = { ...m, extras: { ...emptyExtras, ...(m.extras ?? {}) } };
        return m;
      },
    },
  ),
);

/** True once the saved data has been read from this device. Before that, render a skeleton. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    (cb) => useAimr.persist.onFinishHydration(cb),
    () => useAimr.persist.hasHydrated(),
    () => false,
  );
}

export const newId = () => Math.random().toString(36).slice(2, 10);
