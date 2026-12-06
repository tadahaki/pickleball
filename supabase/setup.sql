begin;

create schema if not exists pickleball;

create table if not exists pickleball.courts (
  id integer generated always as identity primary key,
  name text not null unique,
  surface text not null check (surface in ('Indoor', 'Outdoor')),
  hourly_rate_cents integer not null check (hourly_rate_cents >= 0)
);

create table if not exists pickleball.court_slots (
  court_id integer not null references pickleball.courts (id),
  slot_date date not null,
  start_time time not null check (start_time < time '24:00' and extract(second from start_time) = 0),
  is_available boolean not null,
  primary key (court_id, slot_date, start_time)
);

insert into pickleball.courts (name, surface, hourly_rate_cents)
values
  ('Court 01', 'Indoor', 2400),
  ('Court 02', 'Indoor', 2400),
  ('Court 03', 'Outdoor', 1800),
  ('Court 04', 'Outdoor', 1800)
on conflict (name) do nothing;

with sample_availability (court_name, slot_date, available_hours) as (values
  ('Court 01', date '2026-11-10', array[8, 11, 12, 14, 15]),
  ('Court 02', date '2026-11-10', array[9, 10, 11, 14, 15]),
  ('Court 03', date '2026-11-10', array[8, 10, 12, 13, 15]),
  ('Court 04', date '2026-11-10', array[10, 11, 13, 14]),
  ('Court 01', date '2026-11-11', array[9, 10, 13, 15]),
  ('Court 02', date '2026-11-11', array[8, 10, 12, 13]),
  ('Court 03', date '2026-11-11', array[9, 11, 14]),
  ('Court 04', date '2026-11-11', array[8, 9, 12, 15])
)
insert into pickleball.court_slots (court_id, slot_date, start_time, is_available)
select court.id, sample.slot_date, make_time(slot.hour, 0, 0), slot.hour = any (sample.available_hours)
from sample_availability as sample
join pickleball.courts as court on court.name = sample.court_name
cross join generate_series(8, 15) as slot(hour)
on conflict (court_id, slot_date, start_time) do nothing;

-- Give the availability function read access to the schedule through the Data API.
alter table pickleball.courts enable row level security;
alter table pickleball.court_slots enable row level security;

grant usage on schema pickleball to anon;
grant select (id, name, surface, hourly_rate_cents) on pickleball.courts to anon;
grant select (court_id, slot_date, start_time, is_available) on pickleball.court_slots to anon;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'pickleball' and tablename = 'courts' and policyname = 'read_courts'
  ) then
    create policy read_courts on pickleball.courts for select to anon using (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'pickleball' and tablename = 'court_slots' and policyname = 'read_court_slots'
  ) then
    create policy read_court_slots on pickleball.court_slots for select to anon using (true);
  end if;
end;
$$;

create or replace function public.pickleball_availability(requested_date date, requested_court_id integer)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(court) order by court.name, court.id), '[]'::jsonb)
  from (
    select c.id, c.name, c.surface, c.hourly_rate_cents as "hourlyRateCents",
      coalesce(
        jsonb_agg(jsonb_build_object('time', to_char(s.start_time, 'HH24:MI'), 'available', s.is_available)
          order by s.start_time) filter (where s.start_time is not null),
        '[]'::jsonb
      ) as slots
    from pickleball.courts c
    left join pickleball.court_slots s on s.court_id = c.id
      and s.slot_date = requested_date
      and (requested_court_id is null or c.id = requested_court_id)
    group by c.id
  ) as court;
$$;

revoke execute on function public.pickleball_availability(date, integer) from public, anon, authenticated;
grant execute on function public.pickleball_availability(date, integer) to anon;

notify pgrst, 'reload schema';

commit;
