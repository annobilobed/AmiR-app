"use client";

import { plan } from "@aimr/engine";
import { Calculator } from "lucide-react";
import { useState } from "react";
import { FEASIBILITY_COPY, RULES } from "@/lib/academic";

const field = "min-h-12 w-full rounded-2xl bg-white px-3 text-base text-ink ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-brand-purple";

/** "What do I need?" in 30 seconds, before signing up. Uses the same planning engine as the app. */
export function QuickCheck({ onStart }: { onStart: () => void }) {
  const [open, setOpen] = useState(false);
  const [cgpa, setCgpa] = useState("");
  const [credits, setCredits] = useState("");
  const [semesters, setSemesters] = useState("6");
  const [perSem, setPerSem] = useState("18");
  const [target, setTarget] = useState("3.60");

  const c = Number(cgpa);
  const cr = Number(credits);
  const n = Number(semesters);
  const ps = Number(perSem);
  const t = Number(target);
  const valid =
    cgpa !== "" && c >= 0 && c <= 4 && credits !== "" && Number.isInteger(cr) && cr >= 0 && cr <= 300 && Number.isInteger(n) && n >= 1 && n <= 12 && ps >= 6 && ps <= 36 && t >= 1 && t <= 4;
  const result = valid
    ? plan({
        rules: RULES,
        current: { credits: cr, points10: Math.round(c * 10 * cr) },
        target100: Math.round(t * 100),
        remaining: Array.from({ length: n }, () => ({ level: 300, credits: ps })),
      })
    : null;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-white/15 px-4 text-[15px] font-semibold text-white ring-1 ring-white/30 transition-colors hover:bg-white/25"
      >
        <Calculator className="size-5" aria-hidden />
        Quick check: what do I need?
      </button>
    );
  }

  return (
    <section className="rounded-3xl bg-white p-5 text-ink shadow-[0_12px_32px_-12px_rgba(0,0,0,0.35)]" aria-label="Quick check">
      <h2 className="font-display text-lg font-semibold">What do I need?</h2>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="text-sm font-semibold">
          My CGPA now
          <input className={`${field} mt-1`} inputMode="decimal" placeholder="e.g. 3.40" value={cgpa} onChange={(e) => setCgpa(e.target.value)} />
        </label>
        <label className="text-sm font-semibold">
          Credits done
          <input className={`${field} mt-1`} inputMode="numeric" placeholder="e.g. 36" value={credits} onChange={(e) => setCredits(e.target.value)} />
        </label>
        <label className="text-sm font-semibold">
          Semesters left
          <input className={`${field} mt-1`} inputMode="numeric" value={semesters} onChange={(e) => setSemesters(e.target.value)} />
        </label>
        <label className="text-sm font-semibold">
          Credits per semester
          <input className={`${field} mt-1`} inputMode="numeric" value={perSem} onChange={(e) => setPerSem(e.target.value)} />
        </label>
        <label className="col-span-2 text-sm font-semibold">
          Target CGPA
          <select className={`${field} mt-1`} value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="3.60">First Class (3.60)</option>
            <option value="3.00">Second Class Upper (3.00)</option>
            <option value="2.50">Second Class Lower (2.50)</option>
            <option value="2.00">Third Class (2.00)</option>
          </select>
        </label>
      </div>
      <div className="mt-4 rounded-2xl bg-[#f6f5fb] p-4" aria-live="polite">
        {!result ? (
          <p className="text-[15px] text-ink-soft">Fill in your CGPA and credits to see the average you need.</p>
        ) : result.status === "not-reachable" ? (
          <p className="text-[15px] leading-relaxed">
            Even straight A&apos;s would reach <strong>{result.best.toFixed(2)}</strong>, so <strong>{result.highestReachableClass.name}</strong> is your highest class now. Still very much worth aiming for.
          </p>
        ) : (
          <p className="text-[15px] leading-relaxed">
            You need an average of <strong className="font-display text-xl">{Math.max(0, result.requiredAverage).toFixed(2)}</strong> across your {n} remaining semester{n === 1 ? "" : "s"}.{" "}
            <span className="text-ink-soft">{FEASIBILITY_COPY[result.status].label}.</span>
          </p>
        )}
      </div>
      <button type="button" onClick={onStart} className="mt-4 min-h-12 w-full cursor-pointer rounded-2xl bg-brand-purple font-display font-semibold text-white hover:bg-[#463ea0]">
        Get my full semester-by-semester plan
      </button>
    </section>
  );
}
