-- Date of birth, optional, on each person. The calendar's columns go grown-ups first and then the
-- children, each from oldest to youngest (src/lib/familyOrder.ts). Each person sets their own in
-- Cuenta; admins set it for the profiles without an account they manage (Grupo), as with the name.

alter table public.people add column birth_date date;

-- current_date isn't allowed in a check (it changes); the app doesn't offer future dates.
alter table public.people add constraint people_birth_date_range
  check (birth_date is null or birth_date >= date '1900-01-01');

-- The policy «edit myself and the profiles I manage» already says who; this is the column.
grant update (birth_date) on public.people to authenticated;
