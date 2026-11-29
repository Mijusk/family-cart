-- Three things from the 28-nov research (docs/calendario.md §13 and §14, docs/compra.md):
--   1. Events that repeat every year (birthdays, anniversaries).
--   2. The calendar feed: a private link per person that phone calendars subscribe to.
--   3. The shopping list sorted by the supermarket's aisles.

-- ── 1. Yearly events ─────────────────────────────────────────────────────────

alter table public.events drop constraint events_repeat_check;
alter table public.events add constraint events_repeat_check
  check (repeat in ('none', 'daily', 'weekly', 'biweekly', 'monthly', 'yearly'));

-- As isSeriesDate in src/lib/recurrence.ts. Yearly: same month and day; one on 29 February is on
-- the 28th in the years without a 29th.
create or replace function public.is_series_date(e public.events, d date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select d >= e.start_date and (e.repeat_until is null or d <= e.repeat_until)
     and case e.repeat
       when 'none' then d = e.start_date
       when 'daily' then true
       when 'weekly' then extract(isodow from d)::smallint = any (e.repeat_weekdays)
       when 'biweekly' then extract(isodow from d)::smallint = any (e.repeat_weekdays)
         and ((date_trunc('week', d)::date - date_trunc('week', e.start_date)::date) / 7) % 2 = 0
       when 'monthly' then extract(day from d) = extract(day from e.start_date)
       when 'yearly' then to_char(d, 'MM-DD') = to_char(e.start_date, 'MM-DD')
         or (to_char(e.start_date, 'MM-DD') = '02-29' and to_char(d, 'MM-DD') = '02-28'
             and extract(day from (date_trunc('year', d) + interval '1 month 28 days')::date) <> 29)
       else false
     end
$$;

-- ── 2. Calendar feed ─────────────────────────────────────────────────────────

-- One link per person with an account. Whoever has the token reads that person's calendar, so it
-- is only shown to its owner; making a new one (or removing it) cuts off the old link.
create table public.calendar_feeds (
  person_id uuid primary key references public.people (id) on delete cascade,
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

alter table public.calendar_feeds enable row level security;

create policy "see my feed" on public.calendar_feeds
  for select to authenticated
  using (person_id = public.my_person_id());

-- Creates the link, or replaces it with a new token. Returns the token.
create function public.create_calendar_feed()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := public.require_person();
  new_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  insert into public.calendar_feeds (person_id, token) values (me, new_token)
  on conflict (person_id) do update set token = excluded.token, created_at = now();
  return new_token;
end;
$$;

create function public.delete_calendar_feed()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from public.calendar_feeds where person_id = public.my_person_id()
$$;

-- Everything the link's owner sees in the app: events in full (with folder, owner and exceptions)
-- and the busy slots of the groups they're in. Null for an unknown token.
--
-- The visibility rules are not repeated here: for the rest of the transaction the function acts
-- as the owner (request.jwt.claim.sub, which auth.uid() reads first), so can_view_event() and
-- busy_events() answer exactly as they do in the app. Only service_role (the Edge Function) can
-- call it.
--
-- One-off events older than a year are left out; repeating ones always go in. A «Recordatorio»
-- is only its notification, so it stays out, as in Semana and Mes.
create function public.feed_calendar(feed_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  owner public.people;
begin
  select p.* into owner
    from public.calendar_feeds f join public.people p on p.id = f.person_id
   where f.token = feed_token and p.user_id is not null;
  if owner.id is null then
    return null;
  end if;
  perform set_config('request.jwt.claim.sub', owner.user_id::text, true);

  return jsonb_build_object(
    'name', owner.display_name,
    'timezone', coalesce((
      select g.timezone from public.members m join public.groups g on g.id = m.group_id
       where m.person_id = owner.id and m.status = 'active' and m.left_at is null
       order by m.created_at limit 1
    ), 'Europe/Madrid'),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'title', e.title, 'notes', e.notes, 'location', e.location,
               'all_day', e.all_day, 'start_date', e.start_date, 'start_time', e.start_time,
               'end_time', e.end_time, 'timezone', e.timezone, 'repeat', e.repeat,
               'repeat_weekdays', e.repeat_weekdays, 'repeat_until', e.repeat_until,
               'updated_at', e.updated_at, 'calendar', c.name, 'owner', p.display_name,
               'mine', c.owner_id = owner.id,
               'exceptions', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'occurrence_date', x.occurrence_date, 'status', x.status, 'overrides', x.overrides
                        ) order by x.occurrence_date)
                   from public.event_exceptions x where x.event_id = e.id
               ), '[]')
             ) order by e.start_date)
        from public.events e
        join public.calendars c on c.id = e.calendar_id and c.deleted_at is null
        join public.people p on p.id = c.owner_id
       where e.deleted_at is null
         and not e.reminder_only
         and (e.repeat <> 'none' or e.start_date >= current_date - 365)
         and public.can_view_event(e.id)
    ), '[]'),
    -- The same busy event can come from several groups: once is enough.
    'busy', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'owner', p.display_name, 'all_day', b.all_day, 'start_date', b.start_date,
               'start_time', b.start_time, 'end_time', b.end_time, 'timezone', b.timezone,
               'repeat', b.repeat, 'repeat_weekdays', b.repeat_weekdays, 'repeat_until', b.repeat_until,
               'exceptions', b.exceptions
             ) order by b.start_date)
        from (
          select distinct on (be.id) be.*
            from public.members m, public.busy_events(m.group_id) be
           where m.person_id = owner.id and m.status = 'active' and m.left_at is null
        ) b
        join public.people p on p.id = b.owner_id
       where b.repeat <> 'none' or b.start_date >= current_date - 365
    ), '[]')
  );
end;
$$;

-- ── 3. Aisles of the shopping list ───────────────────────────────────────────

-- The aisle ids are those of src/lib/aisles.ts (its test checks that both lists match). The app
-- guesses each product's aisle from its name; a group can correct it (products.aisle) and put the
-- aisles in the order of its supermarket (groups.aisle_order; null = the app's order).
alter table public.products add column aisle text check (aisle in (
  'fruta', 'panaderia', 'carne', 'pescado', 'charcuteria', 'lacteos', 'despensa', 'desayuno',
  'bebidas', 'congelados', 'limpieza', 'higiene', 'bebe', 'mascotas', 'otros'));

alter table public.groups add column aisle_order text[] check (aisle_order <@ array[
  'fruta', 'panaderia', 'carne', 'pescado', 'charcuteria', 'lacteos', 'despensa', 'desayuno',
  'bebidas', 'congelados', 'limpieza', 'higiene', 'bebe', 'mascotas', 'otros']);

-- Puts a product (by name) in an aisle for the whole group; without one, back to the app's guess.
-- Any active member, as with the rest of the list. Creates the product if it isn't known yet.
create function public.set_product_aisle(gid uuid, product_name text, new_aisle text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  key text := public.normalize_name(product_name);
begin
  if not public.is_group_member(gid) then
    raise exception 'not a member of this group' using errcode = '42501';
  end if;
  if key = '' then
    raise exception 'product name required' using errcode = '22023';
  end if;
  -- Not used yet: it doesn't count towards the usual products.
  insert into public.products (group_id, normalized_name, display_name, aisle, times_used)
  values (gid, key, left(trim(product_name), 80), new_aisle, 0)
  on conflict (group_id, normalized_name) do update set aisle = excluded.aisle, updated_at = now();
end;
$$;

-- The order the group walks the supermarket in; without one (or empty), the app's order.
create function public.set_aisle_order(gid uuid, aisles text[] default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.is_group_member(gid) then
    raise exception 'not a member of this group' using errcode = '42501';
  end if;
  if aisles is not null and cardinality(aisles) <> (select count(distinct a) from unnest(aisles) a) then
    raise exception 'repeated aisle' using errcode = '22023';
  end if;
  update public.groups set aisle_order = nullif(aisles, '{}') where id = gid;
end;
$$;

-- ── Privileges ───────────────────────────────────────────────────────────────

revoke all on public.calendar_feeds from anon, authenticated;
grant select on public.calendar_feeds to authenticated;

revoke execute on function
  public.create_calendar_feed(),
  public.delete_calendar_feed(),
  public.feed_calendar(text),
  public.set_product_aisle(uuid, text, text),
  public.set_aisle_order(uuid, text[])
from public, anon, authenticated;

grant execute on function
  public.create_calendar_feed(),
  public.delete_calendar_feed(),
  public.set_product_aisle(uuid, text, text),
  public.set_aisle_order(uuid, text[])
to authenticated;
-- The calendar-feed Edge Function reads the feed as service_role.
grant execute on function public.feed_calendar(text) to service_role;
