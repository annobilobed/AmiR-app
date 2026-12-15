"use client";

import { DAY_NAMES, buildWeek, formatTime, suggestedWeeklyMinutes, type Badge as BadgeT } from "@aimr/engine";
import { Award, CalendarClock, Flame, Lock, PauseCircle, PlayCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, ButtonLink, Card, PageHeader, SectionTitle } from "@/components/ui";
import { completedSemesters, summarise } from "@/lib/academic";
import { badgesFor, courseLoads, streakFor } from "@/lib/coaching";
import { useAimr, type CheckIn } from "@/lib/store";
import { accountsEnabled } from "@/lib/supabase";
import { useToday } from "@/lib/use-today";

const ANSWERS: { a: CheckIn; label: string }[] = [
  { a: "done", label: "Done" },
  { a: "partly", label: "Partly" },
  { a: "skipped", label: "Skipped" },
];
const GROUPS: { g: BadgeT["group"]; title: string }[] = [
  { g: "start", title: "Getting started" },
  { g: "consistency", title: "Consistency" },
  { g: "growth", title: "Growth" },
  { g: "target", title: "Targets" },
];

function useWeekPlan() {
  const { profile, courses, currentCourses, target100, overrides, plannedCredits, extras } = useAimr();
  const t = extras.timetable;
  if (!t || currentCourses.length === 0) return null;
  const s = summarise(profile!, courses, currentCourses, target100, overrides, plannedCredits);
  const done = completedSemesters(profile!);
  const past = courses.filter((c) => c.semester < done);
  const credits = currentCourses.reduce((a, c) => a + c.credits, 0);
  const pace = s.record.credits ? s.record.points10 / 10 / s.record.credits : undefined;
  const weekly = t.weeklyMinutes ?? suggestedWeeklyMinutes(credits, s.plan && s.plan.status !== "achieved" ? s.plan.requiredAverage : undefined, pace);
  const codes = new Set(currentCourses.map((c) => c.code));
  return {
    semester: done,
    plan: buildWeek({
      courses: courseLoads(currentCourses, past, t.difficulty),
      lectures: t.lectures.filter((l) => codes.has(l.code)),
      commitments: t.commitments,
      prefs: t.prefs,
      weeklyMinutes: weekly,
    }),
  };
}

function StreakCard() {
  const extras = useAimr((s) => s.extras);
  const pause = useAimr((s) => s.pause);
  const resume = useAimr((s) => s.resume);
  const today = useToday();
  const [confirm, setConfirm] = useState(false);
  if (!today.ready) return null;
  const st = streakFor(extras);
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`flex size-12 items-center justify-center rounded-2xl ${st.current > 0 ? "bg-[#f6ecd9] text-[#9a6410]" : "bg-[#efeef8] text-ink-muted"}`}>
            <Flame className="size-6" aria-hidden />
          </span>
          <div>
            <p className="font-display text-2xl font-semibold leading-tight">
              {st.current} week{st.current === 1 ? "" : "s"}
            </p>
            <p className="text-sm text-ink-soft">Study streak · best {st.best}</p>
          </div>
        </div>
        {st.paused ? <Badge tone="push">Paused</Badge> : st.restUsed ? <Badge>Rest week used</Badge> : <Badge tone="good">1 rest week left</Badge>}
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-ink-muted">
        A week counts when you do most of its planned sessions. Miss one week a semester and your streak is kept.
      </p>
      {st.paused ? (
        <Button variant="secondary" className="mt-3 w-full" onClick={() => resume(today.week)}>
          <PlayCircle className="size-5" aria-hidden />
          Resume my semester
        </Button>
      ) : !confirm ? (
        <button className="mt-2 inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-brand-purple" onClick={() => setConfirm(true)}>
          <PauseCircle className="size-4" aria-hidden />
          Pause my semester (vacation, strike, illness)
        </button>
      ) : (
        <div className="mt-3 rounded-2xl bg-[#efeef8] p-4" role="alertdialog" aria-label="Pause your semester">
          <p className="text-[15px]">Pause your streak until you come back? Paused weeks never break it.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                pause(today.week);
                setConfirm(false);
              }}
            >
              Pause
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function ThisWeek() {
  const week = useWeekPlan();
  const today = useToday();
  const checkins = useAimr((s) => s.extras.checkins);
  const checkIn = useAimr((s) => s.checkIn);
  const logWeek = useAimr((s) => s.logWeek);
  const planned = week?.plan.blocks.length ?? 0;
  const semester = week?.semester;

  useEffect(() => {
    if (semester !== undefined && today.ready && planned > 0) logWeek(today.week, planned, semester);
  }, [semester, today.ready, today.week, planned, logWeek]);

  if (!week) {
    return (
      <Card>
        <SectionTitle>Your study week</SectionTitle>
        <p className="text-[15px] leading-relaxed text-ink-soft">
          Add your lectures and aimR builds a weekly study timetable around them: every course gets fair time, harder ones get more, and sleep and meals stay protected.
        </p>
        <ButtonLink href="/coach/setup" className="mt-4 w-full">
          <CalendarClock className="size-5" aria-hidden />
          Build my study timetable
        </ButtonLink>
      </Card>
    );
  }
  const { plan } = week;
  const answers = (today.ready && checkins[today.week]) || {};
  const doneCount = Object.values(answers).filter((a) => a === "done").length;
  const partly = Object.values(answers).filter((a) => a === "partly").length;
  const goal = Math.ceil(0.6 * plan.blocks.length);

  return (
    <Card>
      <SectionTitle action={<ButtonLink href="/coach/setup" variant="ghost" className="min-h-11 px-3">Edit</ButtonLink>}>Your study week</SectionTitle>
      <p className="text-sm text-ink-soft">
        {Math.round((plan.placedMinutes / 60) * 10) / 10} hours planned · {doneCount} of {plan.blocks.length} sessions done{partly ? `, ${partly} partly` : ""} · goal {goal}
      </p>
      {plan.placedMinutes < plan.totalMinutes && (
        <p className="mt-2 rounded-xl bg-[#f7e6ec] px-3 py-2 text-sm text-warn">
          Only {Math.round(plan.placedMinutes / 6) / 10} of {plan.totalMinutes / 60} hours fit around your lectures and commitments. Try fewer hours, a later bedtime or a higher daily limit.
        </p>
      )}
      <div className="mt-4 space-y-4 lg:grid lg:grid-cols-2 lg:gap-x-6 lg:space-y-0">
        {DAY_NAMES.map((name, day) => {
          const blocks = plan.blocks.filter((b) => b.day === day);
          const isToday = today.ready && day === today.day;
          return (
            <section key={name} aria-label={name} className="lg:mb-4">
              <h3 className={`mb-1.5 font-display text-sm font-semibold ${isToday ? "text-brand-purple" : "text-ink-soft"}`}>
                {name}
                {isToday ? " · today" : ""}
              </h3>
              {blocks.length === 0 ? (
                <p className="text-sm text-ink-muted">{day === (useAimr.getState().extras.timetable?.prefs.restDay ?? -1) ? "Rest day" : "No study planned"}</p>
              ) : (
                <ul className="space-y-1.5">
                  {blocks.map((b) => {
                    const answer = answers[b.id];
                    const canCheck = today.ready && day <= today.day;
                    return (
                      <li key={b.id} className={`rounded-2xl px-3 py-2 ring-1 ${answer === "done" ? "bg-[#e3f3ee] ring-transparent" : "bg-white ring-line"}`}>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[15px]">
                            <strong>{b.code}</strong>
                            <span className="text-ink-soft"> · {b.kind === "review" ? "review today's lecture" : "study"}</span>
                          </span>
                          <span className="shrink-0 text-sm text-ink-soft">
                            {formatTime(b.start)}–{formatTime(b.end)}
                          </span>
                        </div>
                        {canCheck && (
                          <div className="mt-1.5 flex gap-1.5" role="group" aria-label={`How did ${b.code} at ${formatTime(b.start)} go?`}>
                            {ANSWERS.map(({ a, label }) => (
                              <button
                                key={a}
                                type="button"
                                aria-pressed={answer === a}
                                onClick={() => checkIn(today.week, b.id, answer === a ? null : a)}
                                className={`min-h-9 flex-1 cursor-pointer rounded-lg text-[13px] font-semibold ring-1 transition-colors ${
                                  answer === a ? "bg-brand-purple text-white ring-brand-purple" : "bg-white text-ink-soft ring-line hover:bg-[#f3f2f9]"
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
      <details className="mt-4 rounded-2xl bg-[#f8f7fc] p-3">
        <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-brand-purple">Why each course gets its time</summary>
        <ul className="mt-2 space-y-2">
          {plan.allocations.map((a) => (
            <li key={a.code} className="text-sm">
              <div className="flex justify-between gap-2">
                <strong>{a.code}</strong>
                <span>
                  {a.minutes / 60} h · {["", "easy", "medium", "hard"][a.difficulty]}
                </span>
              </div>
              <p className="text-ink-muted">{a.reasons.join(" · ")}</p>
            </li>
          ))}
        </ul>
      </details>
    </Card>
  );
}

function Milestones() {
  const { profile, courses, currentCourses, target100, extras } = useAimr();
  const today = useToday();
  if (!today.ready) return null;
  const badges = badgesFor(profile!, courses, currentCourses, target100, extras);
  const earned = badges.filter((b) => b.earned).length;
  return (
    <Card>
      <SectionTitle action={<span className="text-sm text-ink-soft">{earned} of {badges.length}</span>}>Milestones</SectionTitle>
      <div className="space-y-4">
        {GROUPS.map(({ g, title }) => (
          <section key={g} aria-label={title}>
            <h3 className="mb-2 text-sm font-semibold text-ink-soft">{title}</h3>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {badges
                .filter((b) => b.group === g)
                .map((b) => (
                  <li key={b.id} className={`flex gap-3 rounded-2xl p-3 ring-1 ${b.earned ? "bg-[#f6ecd9] ring-transparent" : "bg-white ring-line"}`}>
                    <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${b.earned ? "bg-[#9a6410] text-white" : "bg-[#efeef8] text-ink-muted"}`}>
                      {b.earned ? <Award className="size-5" aria-hidden /> : <Lock className="size-4" aria-hidden />}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-display text-[15px] font-semibold">
                        {b.title}
                        <span className="sr-only">{b.earned ? " (earned)" : " (not yet)"}</span>
                      </span>
                      <span className="block text-[13px] leading-snug text-ink-soft">{b.earned ? (b.detail ?? b.how) : b.how}</span>
                      {!b.earned && b.progress !== undefined && b.progress > 0 && (
                        <span className="mt-1.5 block h-1.5 rounded-full bg-[#efeef8]" aria-hidden>
                          <span className="block h-full rounded-full bg-brand-purple" style={{ width: `${Math.min(100, b.progress * 100)}%` }} />
                        </span>
                      )}
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </Card>
  );
}

export default function Coach() {
  const reset = useAimr((s) => s.reset);
  const [confirmReset, setConfirmReset] = useState(false);
  return (
    <>
      <PageHeader title="Coach" subtitle="Your study week, your streak and your milestones." />
      <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0">
        <div className="space-y-4">
          <ThisWeek />
        </div>
        <div className="space-y-4">
          <StreakCard />
          <Milestones />
          <Card>
            <h2 className="font-display font-semibold">Your data</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
              {accountsEnabled
                ? "Sign in to save your results and plan to your account, or download a backup."
                : "For now, everything you enter stays on this phone. Download a backup to keep a copy."}
            </p>
            <ButtonLink href="/account" variant="secondary" className="mt-3 w-full">
              Account and backup
            </ButtonLink>
            <ButtonLink href="/onboarding" variant="secondary" className="mt-2 w-full">
              Edit my details
            </ButtonLink>
            {!confirmReset ? (
              <button className="mt-3 min-h-11 cursor-pointer font-semibold text-warn" onClick={() => setConfirmReset(true)}>
                Start over
              </button>
            ) : (
              <div className="mt-3 rounded-2xl bg-[#f7e6ec] p-4" role="alertdialog" aria-label="Start over">
                <p className="text-[15px]">Delete everything on this device and start again? This can&apos;t be undone.</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button variant="secondary" onClick={() => setConfirmReset(false)}>
                    Cancel
                  </Button>
                  <Button className="bg-warn hover:bg-[#7f2b47]" onClick={() => reset()}>
                    Delete
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
