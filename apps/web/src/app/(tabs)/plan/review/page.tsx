"use client";

import { reviewSemester, tally, formatGpa, type SemesterReview } from "@aimr/engine";
import { ArrowRight, HeartHandshake, Sparkles, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { Badge, ButtonLink, Card, PageHeader, SectionTitle, inputClass } from "@/components/ui";
import { RULES, completedSemesters, fmt100, semesterLabel, summarise, toResults } from "@/lib/academic";
import { REFLECTION_CHOICES, needsCare, reviewTips } from "@/lib/coaching";
import { useAimr } from "@/lib/store";

const pts = (v100: number) => (Math.abs(v100) / 100).toFixed(2);

function headline(r: SemesterReview): { title: string; text: string; tone: "gold" | "good" | "push" | "warn" | "neutral" } {
  const t = r.target100 !== undefined ? fmt100(r.target100) : null;
  if (!t) return { title: "Here's how your semester went", text: `Semester GPA ${r.gpa}.`, tone: "neutral" };
  switch (r.tone) {
    case "beat":
      return { title: "You beat your target.", text: `${r.gpa} against a target of ${t}. That extra is a buffer for the semesters ahead.`, tone: "gold" };
    case "close":
      return { title: "So close.", text: `${r.gpa}, just ${r.gap.toFixed(2)} short of ${t}. One grade a step higher would likely have done it.`, tone: "push" };
    case "under":
      return { title: "A tough semester, and a fixable one.", text: `${r.gpa} against a target of ${t}. Below, see exactly where the points went and what to change.`, tone: "push" };
    case "far":
      return {
        title: "A hard semester. Let's reset.",
        text: `${r.gpa} against a target of ${t}. It happens to strong students too. Your plan has been re-spread, and the steps below are a fresh start.`,
        tone: "warn",
      };
  }
}

function Review() {
  const params = useSearchParams();
  const router = useRouter();
  const { profile, courses, currentCourses, target100, overrides, plannedCredits, extras, setReflection, markReviewed } = useAimr();
  const p = profile!;
  const done = completedSemesters(p);
  const finished = Array.from({ length: done }, (_, i) => i).filter((i) => courses.some((c) => c.semester === i));
  const asked = Number(params.get("s"));
  const index = finished.includes(asked) ? asked : finished.at(-1);

  useEffect(() => {
    if (index !== undefined) markReviewed();
  }, [index, markReviewed]);

  if (index === undefined) {
    return (
      <div className="lg:max-w-2xl">
        <PageHeader title="Semester review" back="/plan/results" />
        <Card>
          <p className="text-ink-soft">Once a semester&apos;s results are in, its review appears here: what went well, where the points went, and what to change.</p>
          <ButtonLink href="/plan/results" className="mt-4 w-full">Add results</ButtonLink>
        </Card>
      </div>
    );
  }

  const mine = courses.filter((c) => c.semester === index);
  const earlier = courses.filter((c) => c.semester < index);
  const r = reviewSemester(RULES, {
    courses: toResults(mine),
    earlier: toResults(earlier),
    target100: extras.semesterTargets[index],
    aimed: extras.aimed[index],
  });
  const before = tally(toResults(earlier), RULES);
  const after = tally(toResults([...earlier, ...mine]), RULES);
  const h = headline(r);
  const ca = extras.caPercent[index] ?? {};
  const reflection = extras.reflections[index] ?? [];
  const tips = reviewTips(r, ca, reflection);
  const latest = index === finished.at(-1) && index === done - 1;
  const now = latest ? summarise(p, courses, currentCourses, target100, overrides, plannedCredits) : null;
  const maxCost = Math.max(1, ...r.costliest.map((c) => -c.vsTarget100 || c.lost100));
  const rank = (g: string) => RULES.grades.findIndex((x) => x.grade === g);
  const steps = r.whatIf ? r.whatIf.reduce((n, w) => n + rank(w.from) - rank(w.to), 0) : 0;

  const toneBg = { gold: "bg-[#f6ecd9]", good: "bg-[#e3f3ee]", push: "bg-[#e4eef8]", warn: "bg-[#f7e6ec]", neutral: "bg-white" }[h.tone];

  return (
    <div className="lg:max-w-3xl">
      <PageHeader title="Semester review" subtitle={semesterLabel(p, index)} back="/plan/results" />

      {finished.length > 1 && (
        <select
          className={`${inputClass} mb-4`}
          aria-label="Choose a semester to review"
          value={index}
          onChange={(e) => router.replace(`/plan/review?s=${e.target.value}`)}
        >
          {finished.map((i) => (
            <option key={i} value={i}>
              {semesterLabel(p, i)}
            </option>
          ))}
        </select>
      )}

      <section className={`rounded-3xl p-6 ring-1 ring-line ${toneBg}`} aria-label="Summary">
        <h2 className="font-display text-xl font-semibold">{h.title}</h2>
        <p className="mt-2 leading-relaxed text-ink-soft">{h.text}</p>
        <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-black/10 pt-4">
          <div>
            <dt className="text-xs text-ink-muted">Semester GPA</dt>
            <dd className="font-display text-2xl font-semibold">{r.gpa}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">CGPA</dt>
            <dd className="font-display text-lg font-semibold">
              {before.credits ? `${formatGpa(before)} → ` : ""}
              {formatGpa(after)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">vs last semester</dt>
            <dd className="flex items-center gap-1 font-display text-lg font-semibold">
              {r.previous ? (
                <>
                  {r.previous.change >= 0 ? <TrendingUp className="size-5 text-good" aria-hidden /> : <TrendingDown className="size-5 text-warn" aria-hidden />}
                  {r.previous.change >= 0 ? "+" : "−"}
                  {Math.abs(r.previous.change).toFixed(2)}
                </>
              ) : (
                "—"
              )}
            </dd>
          </div>
        </dl>
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionTitle>Where you did well</SectionTitle>
          {r.strengths.length === 0 && r.turnarounds.length === 0 && !(r.previous && r.previous.change > 0) ? (
            <p className="text-[15px] leading-relaxed text-ink-soft">
              Every semester has something to build on. Your best grade was{" "}
              <strong className="text-ink">{[...r.courses].sort((a, b) => a.lost100 - b.lost100)[0]?.grade}</strong> in{" "}
              {[...r.courses].sort((a, b) => a.lost100 - b.lost100)[0]?.code}.
            </p>
          ) : (
            <ul className="space-y-2.5 text-[15px]">
              {r.previous && r.previous.change > 0 && (
                <li className="flex gap-2">
                  <Sparkles className="mt-0.5 size-5 shrink-0 text-good" aria-hidden />
                  Up {r.previous.change.toFixed(2)} on last semester ({r.previous.gpa} → {r.gpa}).
                </li>
              )}
              {r.turnarounds.map((t) => (
                <li key={t.prefix} className="flex gap-2">
                  <Sparkles className="mt-0.5 size-5 shrink-0 text-good" aria-hidden />
                  {t.prefix} turned around: {t.before.toFixed(2)} → {t.now.toFixed(2)}.
                </li>
              ))}
              {r.strengths.slice(0, 4).map((c) => (
                <li key={c.code} className="flex items-baseline justify-between gap-3">
                  <span>
                    <strong>{c.code}</strong>
                    <span className="text-ink-soft"> · {c.metAim ? `aimed for ${c.aimed}, got it` : r.target100 !== undefined ? "above what your target needed" : "top grade"}</span>
                  </span>
                  <Badge tone="good">{c.grade}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <SectionTitle>Where the points went</SectionTitle>
          {r.costliest.length === 0 ? (
            <p className="text-[15px] text-ink-soft">No course fell short. Nothing to fix here.</p>
          ) : (
            <ul className="space-y-3">
              {r.costliest.slice(0, 4).map((c) => {
                const cost = r.target100 !== undefined ? -c.vsTarget100 : c.lost100;
                return (
                  <li key={c.code}>
                    <div className="flex items-baseline justify-between gap-3 text-[15px]">
                      <span>
                        <strong>{c.code}</strong> <span className="text-ink-soft">· {c.grade}{c.aimed ? ` (aimed ${c.aimed})` : ""}</span>
                      </span>
                      <span className="shrink-0 text-sm text-ink-soft">
                        {cost > 0 ? `${pts(cost)} pts ${r.target100 !== undefined ? "below target" : "below an A"}` : "missed your aim"}
                      </span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-[#f3eef1]" aria-hidden>
                      <div className="h-full rounded-full bg-[#c46a8a]" style={{ width: `${Math.max(4, (Math.max(0, cost) / maxCost) * 100)}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {!r.met && (
        <Card className="mt-4">
          <SectionTitle>What would have changed it</SectionTitle>
          {r.whatIf === null ? (
            <p className="text-[15px] leading-relaxed text-ink-soft">
              That target was very steep: even straight A&apos;s this semester couldn&apos;t have reached it. That&apos;s a planning lesson, not a failure.
            </p>
          ) : (
            <>
              <p className="text-[15px] leading-relaxed text-ink-soft">
                {steps <= 3 ? (
                  <>
                    Just {steps} grade step{steps === 1 ? "" : "s"} higher would have reached {fmt100(r.target100!)}. The gap is closable.
                  </>
                ) : steps <= r.courses.length ? (
                  <>
                    About one grade higher in most courses ({steps} steps in all) would have reached {fmt100(r.target100!)}. Focus on the courses below first.
                  </>
                ) : (
                  <>
                    Reaching {fmt100(r.target100!)} would have taken {steps} grade steps, so that target was very steep for one semester. Your new plan spreads what&apos;s
                    needed more evenly; the biggest wins are in these courses:
                  </>
                )}
              </p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {r.whatIf.map((w) => (
                  <li key={w.code} className="rounded-xl bg-[#efeef8] px-3 py-1.5 text-sm">
                    <strong>{w.code}</strong> {w.from} → {w.to}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      )}

      {r.patterns.length > 1 && (
        <Card className="mt-4">
          <SectionTitle>Your subjects so far</SectionTitle>
          <ul className="space-y-2.5">
            {r.patterns.map((s, i) => (
              <li key={s.prefix}>
                <div className="flex items-baseline justify-between text-[15px]">
                  <span>
                    <strong>{s.prefix}</strong>
                    <span className="text-ink-soft"> · {s.courses} courses{i === 0 ? " · your strongest" : i === r.patterns.length - 1 ? " · needs most attention" : ""}</span>
                  </span>
                  <span className="font-display font-semibold">{s.average.toFixed(2)}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-[#efeef8]" aria-hidden>
                  <div className="h-full rounded-full bg-brand-purple" style={{ width: `${(s.average / 4) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {now?.plan && (
        <Card className="mt-4">
          <SectionTitle>What it means now</SectionTitle>
          <p className="text-[15px] leading-relaxed text-ink-soft">
            {now.plan.status === "not-reachable" ? (
              <>
                Your target is out of reach now, but <strong className="text-ink">{now.plan.highestReachableClass.name}</strong> (up to {now.plan.best.toFixed(2)}) is still possible.
              </>
            ) : (
              <>
                To reach {fmt100(target100!)} you now need an average of <strong className="text-ink">{now.plan.requiredAverage.toFixed(2)}</strong>
                {now.plan.semesters[0] ? <>, starting with <strong className="text-ink">{fmt100(now.plan.semesters[0].target100)}</strong> this semester</> : null}.
              </>
            )}
          </p>
          <Link href="/plan" className="mt-3 inline-flex min-h-11 items-center gap-1.5 font-semibold text-brand-purple">
            See your updated plan <ArrowRight className="size-4" aria-hidden />
          </Link>
        </Card>
      )}

      <Card className="mt-4">
        <SectionTitle>What got in the way? (optional, private)</SectionTitle>
        <div className="flex flex-wrap gap-2" role="group" aria-label="What got in the way">
          {REFLECTION_CHOICES.map((c) => {
            const on = reflection.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                onClick={() => setReflection(index, on ? reflection.filter((x) => x !== c.id) : [...reflection, c.id])}
                className={`min-h-11 cursor-pointer rounded-full px-4 text-sm font-semibold ring-1 transition-colors ${on ? "bg-brand-purple text-white ring-brand-purple" : "bg-white text-ink-soft ring-line hover:bg-[#f3f2f9]"}`}
              >
                {c.label}
              </button>
            );
          })}
        </div>
        {needsCare(reflection) && (
          <p className="mt-4 flex gap-3 rounded-2xl bg-[#f7e6ec] p-4 text-[15px] leading-relaxed text-ink">
            <HeartHandshake className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
            <span>
              Thank you for telling us. Grades can wait; you come first. UCC&apos;s counselling and health services are free for students and can help, and talking to someone you trust makes a difference.
            </span>
          </p>
        )}
      </Card>

      <section className="mt-4">
        <h2 className="mb-3 font-display text-base font-semibold">Next steps</h2>
        <div className="grid gap-3 lg:grid-cols-2">
          {tips.map((t) => (
            <Card key={t.title}>
              <h3 className="font-display font-semibold">{t.title}</h3>
              <p className="mt-1 text-[15px] leading-relaxed text-ink-soft">{t.text}</p>
              {t.href && (
                <Link href={t.href} className="mt-2 inline-flex min-h-11 items-center gap-1.5 font-semibold text-brand-purple">
                  Open <ArrowRight className="size-4" aria-hidden />
                </Link>
              )}
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function ReviewPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-3xl bg-[#efeef8]" aria-busy="true" />}>
      <Review />
    </Suspense>
  );
}
