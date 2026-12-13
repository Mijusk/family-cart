-- The assistant inside the app (Luis, 13-dic): a chat that writes in the calendar, the tasks and the
-- shopping list with the same tools as the AI connector, through the Edge Function `assistant`
-- (Claude API, paid from Luis's API credits). Each message the person sends is written down here, so
-- one account can't spend the credits: a daily limit per person. Design notes: docs/asistente.md.

create table public.assistant_requests (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index assistant_requests_person_id_created_at_idx on public.assistant_requests (person_id, created_at);

alter table public.assistant_requests enable row level security;
-- No policies: only start_assistant_request() reads and writes it.

-- Called by the function before each message. Counts the last 24 hours, so the limit doesn't
-- depend on time zones; raises once it is reached, and returns how many are left.
create function public.start_assistant_request()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.require_person();
  daily_limit constant integer := 60;
  used integer;
begin
  select count(*) into used from public.assistant_requests
   where person_id = me and created_at > now() - interval '24 hours';
  if used >= daily_limit then
    raise exception 'assistant daily limit' using errcode = 'P0001';
  end if;
  insert into public.assistant_requests (person_id) values (me);
  return daily_limit - used - 1;
end;
$$;

-- ── Privileges ───────────────────────────────────────────────────────────────

revoke all on public.assistant_requests from anon, authenticated;

revoke execute on function public.start_assistant_request() from public, anon, authenticated;
grant execute on function public.start_assistant_request() to authenticated;
