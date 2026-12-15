"use client";

import { DAY_NAMES, DEFAULT_PREFS, formatTime, parseTime, suggestedWeeklyMinutes, type Commitment, type Difficulty, type Lecture } from "@aimr/engine";
import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, ButtonLink, Card, PageHeader, SectionTitle, inputClass } from "@/components/ui";
import { summarise } from "@/lib/academic";
import { suggestDifficulty } from "@/lib/coaching";
import { useAimr, type Timetable } from "@/lib/store";

const toInput = (m: number) => formatTime(m).padStart(5, "0");
const LEVELS: { d: Difficulty; label: string }[] = [
  { d: 1, label: "Easy" },
  { d: 2, label: "Medium" },
  { d: 3, label: "Hard" },
];

function SlotForm({
  label,
  options,
  onAdd,
}: {
  label: string;
  options?: string[];
  onAdd: (name: string, day: number, start: number, end: number) => void;
}) {
  const [name, setName] = useState(options?.[0] ?? "");
  const [day, setDay] = useState(0);
  const [start, setStart] = useState("08:00");
  const [end, setEnd] = useState("10:00");
  const [error, setError] = useState<string | null>(null);

  function add(e: FormEvent) {
    e.preventDefault();
    const s = parseTime(start);
    const en = parseTime(end);
    if (!name.trim()) return setError(options ? "Choose a course." : "Give it a name, e.g. Fellowship.");
    if (s === null || en === null || en <= s) return setError("The end time must be after the start time.");
    setError(null);
    onAdd(name.trim(), day, s, en);
  }

  return (
    <form onSubmit={add} className="mt-3 space-y-2 rounded-2xl bg-[#f8f7fc] p-3" aria-label={label}>
      <div className="grid grid-cols-2 gap-2">
        {options ? (
          <select className={inputClass} aria-label="Course" value={name} onChange={(e) => setName(e.target.value)}>
            {options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        ) : (
          <input className={inputClass} aria-label="What" placeholder="e.g. Fellowship" value={name} onChange={(e) => setName(e.target.value)} />
        )}
        <select className={inputClass} aria-label="Day" value={day} onChange={(e) => setDay(Number(e.target.value))}>
          {DAY_NAMES.map((d, i) => (
            <option key={d} value={i}>
              {d}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-[1fr_1fr_3rem] gap-2">
        <input className={inputClass} type="time" aria-label="Starts" value={start} onChange={(e) => setStart(e.target.value)} />
        <input className={inputClass} type="time" aria-label="Ends" value={end} onChange={(e) => setEnd(e.target.value)} />
        <Button type="submit" className="px-0!" aria-label={`Add ${options ? "lecture" : "commitment"}`}>
          <Plus className="size-5" aria-hidden />
        </Button>
      </div>
      {error && (
        <p className="text-sm text-warn" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

export default function TimetableSetup() {
  const router = useRouter();
  const { profile, courses, currentCourses, target100, overrides, plannedCredits, extras, setTimetable } = useAimr();
  const saved = extras.timetable;
  const [lectures, setLectures] = useState<Lecture[]>(saved?.lectures ?? []);
  const [commitments, setCommitments] = useState<Commitment[]>(saved?.commitments ?? []);
  const [prefs, setPrefs] = useState(saved?.prefs ?? DEFAULT_PREFS);
  const [difficulty, setDifficulty] = useState<Record<string, Difficulty>>(saved?.difficulty ?? {});
  const [hours, setHours] = useState<string>(saved?.weeklyMinutes ? String(saved.weeklyMinutes / 60) : "");

  if (currentCourses.length === 0) {
    return (
      <div className="lg:max-w-2xl">
        <PageHeader title="Your study timetable" back="/coach" />
        <Card>
          <p className="text-ink-soft">First add the courses you registered for this semester. Then come back to plan your study week around your lectures.</p>
          <ButtonLink href="/semester" className="mt-4 w-full">Add this semester&apos;s courses</ButtonLink>
        </Card>
      </div>
    );
  }

  const s = summarise(profile!, courses, currentCourses, target100, overrides, plannedCredits);
  const credits = currentCourses.reduce((a, c) => a + c.credits, 0);
  const pace = s.record.credits ? s.record.points10 / 10 / s.record.credits : undefined;
  const suggested = suggestedWeeklyMinutes(credits, s.plan && s.plan.status !== "achieved" ? s.plan.requiredAverage : undefined, pace);
  const h = hours === "" ? suggested / 60 : Number(hours);
  const hoursValid = hours === "" || (Number.isFinite(h) && h >= 1 && h <= 60);
  const past = courses.filter((c) => c.semester < (s.remaining[0]?.index ?? Infinity));
  const codes = currentCourses.map((c) => c.code);

  function save() {
    const t: Timetable = {
      lectures,
      commitments,
      prefs,
      difficulty,
      weeklyMinutes: hours === "" ? null : Math.round(h * 2) * 30,
    };
    setTimetable(t);
    router.push("/coach");
  }

  return (
    <div className="lg:max-w-3xl">
      <PageHeader title="Your study timetable" subtitle="Tell aimR your lectures and your week. It plans study time around them, fairly, with more for harder courses." back="/coach" />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionTitle>1. Lectures</SectionTitle>
          {lectures.length === 0 && <p className="text-sm text-ink-soft">Add each lecture from your timetable.</p>}
          <ul className="divide-y divide-line">
            {[...lectures].sort((a, b) => a.day - b.day || a.start - b.start).map((l) => (
              <li key={`${l.code}-${l.day}-${l.start}`} className="flex min-h-12 items-center justify-between gap-2">
                <span className="text-[15px]">
                  <strong>{l.code}</strong> <span className="text-ink-soft">· {DAY_NAMES[l.day]} {formatTime(l.start)}–{formatTime(l.end)}</span>
                </span>
                <button
                  className="flex size-11 cursor-pointer items-center justify-center rounded-xl text-ink-muted hover:bg-[#f7e6ec] hover:text-warn"
                  aria-label={`Remove ${l.code} on ${DAY_NAMES[l.day]}`}
                  onClick={() => setLectures(lectures.filter((x) => x !== l))}
                >
                  <Trash2 className="size-5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <SlotForm label="Add a lecture" options={codes} onAdd={(code, day, start, end) => setLectures([...lectures, { code, day, start, end }])} />
        </Card>

        <Card>
          <SectionTitle>2. Other commitments</SectionTitle>
          <p className="text-sm text-ink-soft">Fellowship, work, sports, tutorials: anything aimR should plan around.</p>
          <ul className="divide-y divide-line">
            {commitments.map((c) => (
              <li key={`${c.label}-${c.day}-${c.start}`} className="flex min-h-12 items-center justify-between gap-2">
                <span className="text-[15px]">
                  <strong>{c.label}</strong> <span className="text-ink-soft">· {DAY_NAMES[c.day]} {formatTime(c.start)}–{formatTime(c.end)}</span>
                </span>
                <button
                  className="flex size-11 cursor-pointer items-center justify-center rounded-xl text-ink-muted hover:bg-[#f7e6ec] hover:text-warn"
                  aria-label={`Remove ${c.label}`}
                  onClick={() => setCommitments(commitments.filter((x) => x !== c))}
                >
                  <Trash2 className="size-5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <SlotForm label="Add a commitment" onAdd={(label, day, start, end) => setCommitments([...commitments, { label, day, start, end }])} />
        </Card>

        <Card>
          <SectionTitle>3. Your day</SectionTitle>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-semibold">
              Study from
              <input className={`${inputClass} mt-1`} type="time" value={toInput(prefs.wake)} onChange={(e) => setPrefs({ ...prefs, wake: parseTime(e.target.value) ?? prefs.wake })} />
            </label>
            <label className="text-sm font-semibold">
              Bedtime
              <input className={`${inputClass} mt-1`} type="time" value={toInput(prefs.sleep)} onChange={(e) => setPrefs({ ...prefs, sleep: parseTime(e.target.value) ?? prefs.sleep })} />
            </label>
            <label className="text-sm font-semibold">
              I study best
              <select className={`${inputClass} mt-1`} value={prefs.prefer} onChange={(e) => setPrefs({ ...prefs, prefer: e.target.value as typeof prefs.prefer })}>
                <option value="any">Any time</option>
                <option value="morning">Mornings</option>
                <option value="afternoon">Afternoons</option>
                <option value="evening">Evenings</option>
              </select>
            </label>
            <label className="text-sm font-semibold">
              Rest day
              <select className={`${inputClass} mt-1`} value={prefs.restDay ?? -1} onChange={(e) => setPrefs({ ...prefs, restDay: Number(e.target.value) < 0 ? null : Number(e.target.value) })}>
                {DAY_NAMES.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
                <option value={-1}>No rest day</option>
              </select>
            </label>
            <label className="col-span-2 text-sm font-semibold">
              Most study in one day
              <select className={`${inputClass} mt-1`} value={prefs.maxPerDay} onChange={(e) => setPrefs({ ...prefs, maxPerDay: Number(e.target.value) })}>
                {[2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n * 60}>
                    {n} hours
                  </option>
                ))}
              </select>
            </label>
          </div>
          {prefs.sleep <= prefs.wake && <p className="mt-2 text-sm text-warn">Bedtime must be later than your study start time.</p>}
          <p className="mt-2 text-[13px] text-ink-muted">aimR never plans study over meals (12:30–1:30 and 6:30–7:30) or past bedtime.</p>
        </Card>

        <Card>
          <SectionTitle>4. How hard is each course?</SectionTitle>
          <p className="text-sm text-ink-soft">aimR suggests a level from your past grades and CA. Change it if you know better.</p>
          <ul className="mt-2 space-y-3">
            {currentCourses.map((c) => {
              const sug = suggestDifficulty(c, past);
              const value = difficulty[c.code] ?? sug.difficulty;
              return (
                <li key={c.id}>
                  <div className="flex items-baseline justify-between gap-2">
                    <strong className="text-[15px]">{c.code}</strong>
                    <span className="text-[13px] text-ink-muted">{sug.reasons[0]}</span>
                  </div>
                  <div className="mt-1 grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={`How hard is ${c.code}`}>
                    {LEVELS.map((l) => (
                      <button
                        key={l.d}
                        type="button"
                        role="radio"
                        aria-checked={value === l.d}
                        onClick={() => setDifficulty({ ...difficulty, [c.code]: l.d })}
                        className={`min-h-11 cursor-pointer rounded-xl text-sm font-semibold ring-1 transition-colors ${value === l.d ? "bg-brand-purple text-white ring-brand-purple" : "bg-white text-ink-soft ring-line hover:bg-[#f3f2f9]"}`}
                      >
                        {l.label}
                        {sug.difficulty === l.d && <span className="block text-[11px] font-normal opacity-80">suggested</span>}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <Card className="mt-4">
        <SectionTitle>5. Study hours a week</SectionTitle>
        <div className="flex flex-wrap items-center gap-3">
          <input
            className={`${inputClass} w-28 text-center`}
            type="number"
            inputMode="decimal"
            min={1}
            max={60}
            step={0.5}
            aria-label="Study hours a week"
            placeholder={String(suggested / 60)}
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
          <span className="text-ink-soft">hours, outside lectures</span>
          {hours !== "" && (
            <button type="button" className="min-h-11 cursor-pointer font-semibold text-brand-purple" onClick={() => setHours("")}>
              Use aimR&apos;s suggestion ({suggested / 60} h)
            </button>
          )}
        </div>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">
          aimR suggests {suggested / 60} hours for your {credits} credits{s.plan && pace !== undefined && s.plan.requiredAverage > pace ? ", a little more because your target needs a faster pace" : ""}.
        </p>
        {!hoursValid && <p className="mt-2 text-sm text-warn">Enter between 1 and 60 hours.</p>}
      </Card>

      <Button className="mt-5 w-full lg:max-w-sm" disabled={!hoursValid || prefs.sleep <= prefs.wake} onClick={save}>
        Build my study week
      </Button>
    </div>
  );
}
