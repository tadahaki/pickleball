begin;

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

create table pickleball.court_slot_holds (
  id bigint generated always as identity primary key,
  court_id integer not null,
  slot_date date not null,
  start_time time not null,
  player_id uuid not null references auth.users (id) on delete cascade,
  held_during tstzrange not null,
  slot_period tsrange generated always as (
    tsrange(slot_date + start_time, slot_date + start_time + interval '1 hour', '[)')
  ) stored,
  foreign key (court_id, slot_date, start_time)
    references pickleball.court_slots (court_id, slot_date, start_time),
  -- Playing times can overlap only when the holds themselves are never active together.
  constraint court_slot_holds_no_overlap exclude using gist (
    court_id with =,
    slot_period with &&,
    held_during with &&
  )
);

create index court_slot_holds_slot_idx on pickleball.court_slot_holds (court_id, slot_date, start_time);
create index court_slot_holds_player_idx on pickleball.court_slot_holds (player_id);

alter table pickleball.court_slot_holds enable row level security;
revoke all on table pickleball.court_slot_holds from public, anon, authenticated;

create function public.pickleball_hold_slot(
  requested_court_id integer,
  requested_date date,
  requested_time time
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  player uuid := auth.uid();
  hold_starts_at timestamptz;
  hold_expires_at timestamptz;
begin
  if player is null then
    raise sqlstate 'PT401' using message = 'Sign in to reserve a slot.';
  end if;

  -- Keep the slot's existing availability flag stable until the hold is written.
  perform 1 from pickleball.court_slots s
    where s.court_id = requested_court_id and s.slot_date = requested_date
      and s.start_time = requested_time and s.is_available
    for share;
  if not found then
    raise sqlstate 'PT409' using message = 'This slot is no longer available.';
  end if;

  hold_starts_at := clock_timestamp();
  insert into pickleball.court_slot_holds (court_id, slot_date, start_time, player_id, held_during)
  values (requested_court_id, requested_date, requested_time, player,
    tstzrange(hold_starts_at, hold_starts_at + interval '10 minutes', '[)'))
  on conflict on constraint court_slot_holds_no_overlap do nothing
  returning upper(held_during) into hold_expires_at;

  if hold_expires_at is null then
    -- A repeated confirmation by the same player returns their original deadline.
    select upper(h.held_during) into hold_expires_at
    from pickleball.court_slot_holds h
    where h.court_id = requested_court_id and h.slot_date = requested_date
      and h.start_time = requested_time and h.player_id = player
      and h.held_during @> clock_timestamp();
    if not found then
      raise sqlstate 'PT409' using message = 'This slot is no longer available.';
    end if;
  end if;

  return hold_expires_at;
end;
$$;

revoke execute on function public.pickleball_hold_slot(integer, date, time) from public, anon, authenticated;
grant execute on function public.pickleball_hold_slot(integer, date, time) to authenticated;

-- Keep the original RPC and payload shape. The public schedule exposes only a hold deadline.
create or replace function public.pickleball_availability(requested_date date, requested_court_id integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(court) order by court.name, court.id), '[]'::jsonb)
  from (
    select c.id, c.name, c.surface, c.hourly_rate_cents as "hourlyRateCents",
      coalesce(
        jsonb_agg(jsonb_build_object(
          'time', to_char(s.start_time, 'HH24:MI'),
          'available', s.is_available and hold.expires_at is null,
          'heldUntil', hold.expires_at
        ) order by s.start_time) filter (where s.start_time is not null),
        '[]'::jsonb
      ) as slots
    from pickleball.courts c
    left join pickleball.court_slots s on s.court_id = c.id
      and s.slot_date = requested_date
      and (requested_court_id is null or c.id = requested_court_id)
    left join lateral (
      select max(upper(h.held_during)) as expires_at
      from pickleball.court_slot_holds h
      where s.is_available and h.court_id = s.court_id
        and h.slot_period && tsrange(s.slot_date + s.start_time,
          s.slot_date + s.start_time + interval '1 hour', '[)')
        and h.held_during @> statement_timestamp()
    ) hold on true
    group by c.id
  ) as court;
$$;

revoke execute on function public.pickleball_availability(date, integer) from public, anon, authenticated;
grant execute on function public.pickleball_availability(date, integer) to anon;

notify pgrst, 'reload schema';

commit;
