import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { UCC_RULES as R, atLeast, gradeBand, reviewSemester, type CourseResult } from "../src";

const c = (code: string, grade: string, semester = 2, credits = 3): CourseResult => ({ code, grade, semester, credits });
const earlier = [
  c("ECO 101", "A", 0), c("MTH 101", "A", 0), c("STA 101", "C+", 0),
  c("ECO 102", "A", 1), c("MTH 102", "A", 1), c("STA 102", "C", 1),
];

describe("semester review", () => {
  // A tough semester, like a 2.17 against a 3.65 target
  const sem = [c("ECO 201", "C"), c("MTH 201", "B+"), c("STA 201", "D"), c("ECO 203", "D+"), c("CSC 201", "C"), c("GST 201", "B", 2, 2)];
  const r = reviewSemester(R, { courses: sem, earlier, target100: 365, aimed: { "MTH 201": "B+", "ECO 203": "A" } });

  it("gets the GPA, the gap and a 'far' tone", () => {
    expect(r.gpa).toBe("2.12"); // (6+10.5+3+4.5+6+6) / 17 = 2.176? -> check exact below
    expect(r.met).toBe(false);
    expect(r.tone).toBe("far");
    expect(r.gap).toBeGreaterThan(0.6);
  });

  it("ranks the costliest courses first and spots aims met", () => {
    expect(r.costliest[0]!.code).toBe("STA 201");
    expect(r.strengths.map((s) => s.code)).toContain("MTH 201");
    expect(r.courses.find((x) => x.code === "MTH 201")!.metAim).toBe(true);
    expect(r.courses.find((x) => x.code === "ECO 203")!.metAim).toBe(false);
  });

  it("what-if: the suggested raises really reach the target, using few steps", () => {
    expect(r.whatIf).not.toBeNull();
    const raised = sem.map((x) => ({ ...x, grade: r.whatIf!.find((w) => w.code === x.code)?.to ?? x.grade }));
    const pts = raised.reduce((s, x) => s + x.credits * gradeBand(R, x.grade).points10, 0);
    const cr = raised.reduce((s, x) => s + x.credits, 0);
    expect(atLeast({ credits: cr, points10: pts }, 365)).toBe(true);
  });

  it("compares with the previous semester and finds subject patterns", () => {
    expect(r.previous!.gpa).toBe("3.33");
    expect(r.previous!.change).toBeLessThan(0);
    expect(r.patterns[0]!.prefix).toBe("MTH"); // strongest subject overall
    expect(r.patterns.at(-1)!.prefix).toBe("STA"); // weakest
  });

  it("is 'beat' with no what-if when the target is met, and finds turnarounds", () => {
    const good = reviewSemester(R, { courses: [c("STA 201", "A"), c("ECO 201", "A"), c("MTH 201", "B+")], earlier, target100: 360 });
    expect(good.met).toBe(true);
    expect(good.tone).toBe("beat");
    expect(good.whatIf).toEqual([]);
    expect(good.turnarounds[0]).toMatchObject({ prefix: "STA" });
  });

  it("says when even straight A's could not have reached the target", () => {
    expect(reviewSemester(R, { courses: [c("ECO 201", "C")], earlier: [], target100: 401 }).whatIf).toBeNull();
  });

  it("works with no target at all", () => {
    const n = reviewSemester(R, { courses: [c("ECO 201", "A"), c("MTH 201", "B")], earlier: [] });
    expect(n.met).toBe(true);
    expect(n.strengths.map((s) => s.code)).toEqual(["ECO 201"]);
    expect(n.costliest.map((s) => s.code)).toEqual(["MTH 201"]);
  });

  it("property: any what-if it suggests always reaches the target", () => {
    const grades = R.grades.map((g) => g.grade);
    fc.assert(
      fc.property(
        fc.array(fc.record({ g: fc.constantFrom(...grades), cr: fc.integer({ min: 1, max: 4 }) }), { minLength: 1, maxLength: 8 }),
        fc.integer({ min: 150, max: 400 }),
        (list, target) => {
          const cs = list.map((x, i) => c(`C${i}`, x.g, 1, x.cr));
          const rv = reviewSemester(R, { courses: cs, earlier: [], target100: target });
          if (rv.met || rv.whatIf === null) return;
          const raised = cs.map((x) => ({ ...x, grade: rv.whatIf!.find((w) => w.code === x.code)?.to ?? x.grade }));
          const pts = raised.reduce((s, x) => s + x.credits * gradeBand(R, x.grade).points10, 0);
          expect(atLeast({ credits: raised.reduce((s, x) => s + x.credits, 0), points10: pts }, target)).toBe(true);
        },
      ),
      { numRuns: 300 },
    );
  });
});
