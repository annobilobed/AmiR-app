# aimR

aimR helps university students plan, track and reach their GPA and CGPA targets, semester by
semester, starting with the University of Cape Coast. Tagline: *aimR: aim higher.*

![aimR screens](docs/screens.png)

Watch the 44-second walkthrough: [docs/aimr-walkthrough.mp4](docs/aimr-walkthrough.mp4)

## Repository layout

| Path | What it is |
|---|---|
| `packages/engine` | `@aimr/engine`: the deterministic planning engine (pure TypeScript, no AI). GPA/CGPA, class of degree, feasibility, the semester-by-semester plan, points budget, grade combinations, exam score needed. Rules per university are data (`src/rules.ts`). |
| `apps/web` | `@aimr/web`: the Next.js 16 web app (mobile-first, installable). |
| `apps/web/public/brand` | The logo set and its usage guide. |
| `supabase/migrations` | The PostgreSQL schema: tables, row-level security and the sync functions. |

## Run it

Needs Node 22+ and pnpm 10.

```bash
pnpm install
pnpm dev        # http://localhost:3000
pnpm test       # engine and sync tests
pnpm test:db    # database schema and security tests (PostgreSQL in Node)
pnpm build
```

## Status

Phase 1, free launch setup (product doc section 8.1). Working now:

- Onboarding, results entry by hand or from a screenshot (Tesseract.js on the device; the image
  is never uploaded), CGPA and class of degree.
- Targets with a feasibility check, the front-loaded semester plan, points budget and grade options.
- CA tracking per course: exam score needed, status, likely grade range, semester outlook.
- Results day: final grades become results, the student moves on, the plan re-spreads.
- Installable and offline after the first visit (service worker in `apps/web/public/sw.js`).

- Accounts (PostgreSQL on Supabase): sign-in by email link or code, local-first sync, a choice when
  a phone and an account both hold data, backup file download and restore, account deletion.
  Switched on once the database is connected: see [docs/SETUP.md](docs/SETUP.md).

- Semester review: what went well, where the points went, the fewest grade changes that would have
  reached the target, subject patterns, what it means for the plan, next steps and an optional
  private reflection (with a care note when health or personal issues come up).
- Study timetable: lectures, commitments and the student's day in; a fair weekly study plan out
  (a minimum for every course, more for harder ones, same-day lecture reviews, meals, sleep and a
  rest day protected), with check-ins.
- Weekly study streak (a forgiven rest week each semester, pauses for vacations or strikes) and
  milestones that reward setup, consistency, growth and targets. Private, never compared.
- "What do I need?" quick check on the welcome page, no signup.

Next (needs an AI provider and key): reading timetable photos, the Ask aimR assistant, self-tests.

## Open questions to confirm with UCC before launch

The engine's cautious defaults are in `packages/engine/src/rules.ts`:

- **Resits:** default is that both attempts count (never overstates a CGPA).
- **Rounding at class boundaries:** default is no rounding (3.595 is Second Class Upper).
- **CA/exam split:** 40/60 placeholder.
- **Courses excluded from the CGPA:** students can mark a course as excluded.
