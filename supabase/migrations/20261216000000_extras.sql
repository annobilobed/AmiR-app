-- aimR: semester history (targets, aimed grades, CA, reflections), the study timetable,
-- check-ins, weekly records and pauses. Run after 20261215000000_planned_credits.sql.
-- One JSON object per student; the app validates its shape. Capped at 256 KB.

alter table public.profiles
  add column extras jsonb not null default '{}'::jsonb
  check (jsonb_typeof(extras) = 'object' and pg_column_size(extras) <= 262144);

create or replace function public.load_state()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select case when p.user_id is null then null else jsonb_build_object(
    'profile', jsonb_build_object(
      'name', p.name,
      'university', p.university,
      'programme', p.programme,
      'entryLevel', p.entry_level,
      'programmeYears', p.programme_years,
      'currentLevel', p.current_level,
      'currentSemester', p.current_semester,
      'creditsPerSemester', p.credits_per_semester),
    'target100', p.target100,
    'overrides', p.overrides,
    'plannedCredits', p.planned_credits,
    'extras', p.extras,
    'updatedAt', p.updated_at,
    'courses', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'semester', c.semester, 'code', c.code, 'credits', c.credits,
        'grade', c.grade, 'excluded', c.excluded) order by c.semester, c.code)
      from public.courses c where c.user_id = p.user_id), '[]'::jsonb),
    'currentCourses', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', k.id, 'code', k.code, 'credits', k.credits, 'targetGrade', k.target_grade,
        'caEarned', k.ca_earned, 'caAssessed', k.ca_assessed) order by k.position)
      from public.current_courses k where k.user_id = p.user_id), '[]'::jsonb)
  ) end
  from (select auth.uid() as uid) me
  left join public.profiles p on p.user_id = me.uid;
$$;

create or replace function public.save_state(state jsonb)
returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  p jsonb := state -> 'profile';
  saved timestamptz := now();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'state.profile is required' using errcode = '22023';
  end if;

  insert into public.profiles as t (user_id, name, university, programme, entry_level, programme_years,
                                    current_level, current_semester, credits_per_semester, target100, overrides, planned_credits, extras, updated_at)
  values (uid,
          coalesce(p ->> 'name', ''),
          coalesce(p ->> 'university', 'ucc'),
          coalesce(p ->> 'programme', ''),
          (p ->> 'entryLevel')::smallint,
          (p ->> 'programmeYears')::smallint,
          (p ->> 'currentLevel')::smallint,
          (p ->> 'currentSemester')::smallint,
          coalesce((p ->> 'creditsPerSemester')::smallint, 18),
          (state ->> 'target100')::smallint,
          coalesce(state -> 'overrides', '{}'::jsonb),
          coalesce(state -> 'plannedCredits', '{}'::jsonb),
          coalesce(state -> 'extras', '{}'::jsonb),
          saved)
  on conflict (user_id) do update set
    name = excluded.name, university = excluded.university, programme = excluded.programme,
    entry_level = excluded.entry_level, programme_years = excluded.programme_years,
    current_level = excluded.current_level, current_semester = excluded.current_semester,
    credits_per_semester = excluded.credits_per_semester, target100 = excluded.target100,
    overrides = excluded.overrides, planned_credits = excluded.planned_credits,
    extras = excluded.extras, updated_at = excluded.updated_at;

  delete from public.courses where user_id = uid;
  insert into public.courses (id, user_id, semester, code, credits, grade, excluded, updated_at)
  select c ->> 'id', uid, (c ->> 'semester')::smallint, c ->> 'code', (c ->> 'credits')::smallint,
         c ->> 'grade', coalesce((c ->> 'excluded')::boolean, false), saved
  from jsonb_array_elements(coalesce(state -> 'courses', '[]'::jsonb)) as c;

  delete from public.current_courses where user_id = uid;
  insert into public.current_courses (id, user_id, code, credits, target_grade, ca_earned, ca_assessed, position, updated_at)
  select k ->> 'id', uid, k ->> 'code', (k ->> 'credits')::smallint, k ->> 'targetGrade',
         (k ->> 'caEarned')::numeric, (k ->> 'caAssessed')::numeric, (ord - 1)::smallint, saved
  from jsonb_array_elements(coalesce(state -> 'currentCourses', '[]'::jsonb)) with ordinality as x(k, ord);

  return saved;
end;
$$;
