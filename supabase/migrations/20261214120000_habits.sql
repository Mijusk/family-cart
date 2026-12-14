-- Hábitos y propósitos (Luis, 14-dic): each person writes down habits they want to keep (leer 15
-- minutos, caminar 10.000 pasos…) and ticks them off day by day. A «propósito» is the same with an
-- end: N days from the day it starts (30 días sin azúcar). Private: each person sees only their
-- own; the month's summary is shared by hand (WhatsApp) from the app. Streaks and the summary are
-- worked out in the app from the ticked days (src/lib/habits.ts). Design notes: docs/habitos.md.

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null default public.my_person_id() references public.people (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  emoji text not null default '⭐' check (char_length(emoji) between 1 and 16),
  -- Null: a habit with no end. A number: a «propósito» of that many days from start_day.
  target_days integer check (target_days between 1 and 366),
  -- The day on the person's device when they started it.
  start_day date not null,
  -- Left aside («Dejarlo»): kept for the summaries of the months it was on, no longer ticked.
  archived_on date,
  created_at timestamptz not null default now()
);

create index habits_person_id_idx on public.habits (person_id);

create table public.habit_checks (
  habit_id uuid not null references public.habits (id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (habit_id, day)
);

alter table public.habits enable row level security;
alter table public.habit_checks enable row level security;

create policy "my habits" on public.habits
  for all to authenticated
  using (person_id = public.my_person_id())
  with check (person_id = public.my_person_id());

-- Ticks only on my habits, and only today or yesterday (a device's day can be one ahead or behind
-- the database's): the past can't be filled in afterwards, but yesterday forgotten can.
create policy "see my habit checks" on public.habit_checks
  for select to authenticated
  using (exists (select 1 from public.habits h where h.id = habit_id and h.person_id = public.my_person_id()));

create policy "tick my habits" on public.habit_checks
  for insert to authenticated
  with check (
    day between current_date - 2 and current_date + 1
    and exists (select 1 from public.habits h where h.id = habit_id and h.person_id = public.my_person_id())
  );

create policy "untick my habits" on public.habit_checks
  for delete to authenticated
  using (
    day between current_date - 2 and current_date + 1
    and exists (select 1 from public.habits h where h.id = habit_id and h.person_id = public.my_person_id())
  );

-- ── Privileges ───────────────────────────────────────────────────────────────

revoke all on public.habits from anon, authenticated;
grant select (id, person_id, title, emoji, target_days, start_day, archived_on, created_at) on public.habits to authenticated;
grant insert (title, emoji, target_days, start_day) on public.habits to authenticated;
grant update (title, emoji, target_days, archived_on) on public.habits to authenticated;
grant delete on public.habits to authenticated;

revoke all on public.habit_checks from anon, authenticated;
grant select (habit_id, day, created_at) on public.habit_checks to authenticated;
grant insert (habit_id, day) on public.habit_checks to authenticated;
grant delete on public.habit_checks to authenticated;
