"use client";

import { atLeast, formatGpa, tally } from "@aimr/engine";
import { CircleCheck, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Badge, Button, ButtonLink, Card, PageHeader, inputClass } from "@/components/ui";
import { RULES, completedSemesters, fmt100, semesterLabel, summarise, toResults, totalSemesters } from "@/lib/academic";
import { newId, useAimr, type StoredCourse } from "@/lib/store";

const GRADES = RULES.grades.map((g) => g.grade);

function AddCourse({ semester }: { semester: number }) {
  const upsert = useAimr((s) => s.upsertCourse);
  const [code, setCode] = useState("");
  const [credits, setCredits] = useState(3);
  const [grade, setGrade] = useState("A");

  function add(e: FormEvent) {
    e.preventDefault();
    const clean = code.trim().toUpperCase().replace(/^([A-Z]+)\s*(\d)/, "$1 $2");
    if (!clean) return;
    upsert({ id: newId(), semester, code: clean, credits, grade });
    setCode("");
  }

  return (
    <form onSubmit={add} className="mt-3 grid grid-cols-[1fr_4.5rem_4.5rem_3rem] gap-2" aria-label="Add a course">
      <input
        className={inputClass}
        placeholder="Code"
        aria-label="Course code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        autoCapitalize="characters"
      />
      <input
        className={`${inputClass} px-2 text-center`}
        type="number"
        inputMode="numeric"
        min={1}
        max={12}
        aria-label="Credits"
        value={credits}
        onChange={(e) => setCredits(Number(e.target.value))}
      />
      <select className={`${inputClass} px-2`} aria-label="Grade" value={grade} onChange={(e) => setGrade(e.target.value)}>
        {GRADES.map((g) => (
          <option key={g}>{g}</option>
        ))}
      </select>
      <Button type="submit" className="px-0!" aria-label="Add course">
        <Plus className="size-5" aria-hidden />
      </Button>
    </form>
  );
}

function CourseRow({ c }: { c: StoredCourse }) {
  const upsert = useAimr((s) => s.upsertCourse);
  const remove = useAimr((s) => s.removeCourse);
  return (
    <li className="grid grid-cols-[1fr_4.5rem_4.5rem_3rem] items-center gap-2 py-1.5">
      <span className="truncate pl-1 font-semibold">{c.code}</span>
      <span className="text-center text-ink-soft">{c.credits} cr</span>
      <select
        className={`${inputClass} min-h-11 px-2`}
        aria-label={`Grade for ${c.code}`}
        value={c.grade}
        onChange={(e) => upsert({ ...c, grade: e.target.value })}
      >
        {GRADES.map((g) => (
          <option key={g}>{g}</option>
        ))}
      </select>
      <button
        onClick={() => remove(c.id)}
        className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-[#f7e6ec] hover:text-warn"
        aria-label={`Remove ${c.code}`}
      >
        <Trash2 className="size-5" aria-hidden />
      </button>
    </li>
  );
}

/** The semester the student is in now: add its grades when results are out, then move on. */
interface Finished {
  index: number;
  label: string;
  gpa: string;
  target100?: number;
  beat: boolean;
}

function CurrentSemester({ target100, onFinished }: { target100?: number; onFinished: (f: Finished) => void }) {
  const profile = useAimr((s) => s.profile)!;
  const courses = useAimr((s) => s.courses);
  const advance = useAimr((s) => s.advanceSemester);
  const [confirming, setConfirming] = useState(false);
  const index = completedSemesters(profile);
  if (index >= totalSemesters(profile)) return null;
  const label = semesterLabel(profile, index);
  const mine = courses.filter((c) => c.semester === index);
  const t = tally(toResults(mine), { ...RULES, resitRule: "both" });
  const isLast = index + 1 >= totalSemesters(profile);
  const nextLabel = isLast ? "graduation" : semesterLabel(profile, index + 1);

  return (
    <Card className="ring-2 ring-brand-purple/40">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h2 className="font-display font-semibold">
          {label} <Badge tone="push">This semester</Badge>
        </h2>
        <span className="shrink-0 whitespace-nowrap text-sm text-ink-soft">{t.credits ? `GPA ${formatGpa(t)}` : ""}</span>
      </div>
      <p className="text-sm leading-relaxed text-ink-soft">Results out for this semester? Add your grades here, then tap the button below.</p>
      {mine.length > 0 && (
        <ul className="mt-2 divide-y divide-line">
          {mine.map((c) => (
            <CourseRow key={c.id} c={c} />
          ))}
        </ul>
      )}
      <AddCourse semester={index} />
      {!confirming ? (
        <Button variant="secondary" className="mt-4 w-full" disabled={mine.length === 0} onClick={() => setConfirming(true)}>
          <CircleCheck className="size-5" aria-hidden />
          This semester is finished
        </Button>
      ) : (
        <div className="mt-4 rounded-2xl bg-[#efeef8] p-4" role="alertdialog" aria-label="Finish this semester">
          <p className="text-[15px] leading-relaxed">
            Save these {mine.length} result{mine.length === 1 ? "" : "s"} and move to <strong>{nextLabel}</strong>? Your CGPA and plan will update.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Not yet
            </Button>
            <Button
              onClick={() => {
                // Compared exactly, like the rest of the engine: gold only when the target is met.
                const beat = target100 !== undefined && t.credits > 0 && atLeast(t, target100);
                advance(beat, target100);
                setConfirming(false);
                onFinished({ index, label, gpa: formatGpa(t), target100, beat });
              }}
            >
              Yes, move on
            </Button>
          </div>
        </div>
      )}
      {mine.length === 0 && <p className="mt-2 text-center text-[13px] text-ink-muted">Add at least one course to finish the semester.</p>}
    </Card>
  );
}

export default function Results() {
  const { profile, courses, currentCourses, target100, overrides, plannedCredits } = useAimr();
  const s = summarise(profile!, courses, currentCourses, target100, overrides, plannedCredits);
  const [finished, setFinished] = useState<Finished | null>(null);

  return (
    <>
      <PageHeader
        title="Your results"
        subtitle="Add the courses and grades from your result slips, including this semester's when they're out. Your CGPA updates as you type."
        back="/plan"
      />
      <div className="mb-5 flex items-center justify-between rounded-3xl bg-white p-5 ring-1 ring-line">
        <div>
          <p className="text-sm text-ink-soft">CGPA so far</p>
          <p className="font-display text-3xl font-semibold">{s.cgpa}</p>
        </div>
        <div className="text-right">
          <Badge tone={s.record.credits ? "good" : "neutral"}>{s.className}</Badge>
          <p className="mt-1.5 text-sm text-ink-soft">{s.record.credits} credits</p>
        </div>
      </div>

      {finished && (
        <p
          className={`mb-4 flex items-start gap-2 rounded-2xl p-4 text-[15px] leading-relaxed ${finished.beat ? "bg-[#f6ecd9] text-[#7a4d14]" : "bg-[#e4eef8] text-push"}`}
          role="status"
        >
          <CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span>
            {finished.label} is saved: GPA {finished.gpa}.{" "}
            {finished.target100 === undefined
              ? "Your CGPA is updated."
              : finished.beat
                ? `You beat your target of ${fmt100(finished.target100)}. That extra is a buffer for the semesters ahead.`
                : `Your target was ${fmt100(finished.target100)}. Your remaining targets have been re-spread so your goal is still within reach.`}{" "}
            <Link href={`/plan/review?s=${finished.index}`} className="font-semibold underline underline-offset-2">
              See your semester review
            </Link>
          </span>
        </p>
      )}

      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5 lg:space-y-0">
        {s.semesters.map((sem) => (
          <Card key={sem.index}>
            <div className="mb-2 flex items-baseline justify-between">
              <h2 className="font-display font-semibold">{sem.label}</h2>
              <span className="flex items-baseline gap-3 text-sm text-ink-soft">
                {sem.tally.credits ? `GPA ${sem.gpa}` : "No courses yet"}
                {sem.tally.credits > 0 && (
                  <Link href={`/plan/review?s=${sem.index}`} className="inline-flex min-h-9 items-center font-semibold text-brand-purple">
                    Review
                  </Link>
                )}
              </span>
            </div>
            {sem.courses.length > 0 && (
              <ul className="divide-y divide-line">
                {sem.courses.map((c) => (
                  <CourseRow key={c.id} c={c} />
                ))}
              </ul>
            )}
            <AddCourse semester={sem.index} />
          </Card>
        ))}
        <CurrentSemester target100={s.plan?.semesters[0]?.target100} onFinished={setFinished} />
      </div>

      <ButtonLink href="/plan/import" variant="secondary" className="mt-5 w-full">
        Import from a screenshot
      </ButtonLink>
      <ButtonLink href="/plan/target" className="mt-3 w-full">
        {target100 ? "Review my target" : "Next: set my target"}
      </ButtonLink>
    </>
  );
}
