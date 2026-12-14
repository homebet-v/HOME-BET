create table public.player_presence_days (
  casino_id uuid not null references public.casinos(id),
  player_id uuid not null,
  active_day date not null,
  primary key (casino_id, player_id, active_day),
  foreign key (player_id, casino_id) references public.profiles(id, casino_id) on delete cascade
);

alter table public.player_presence_days enable row level security;
revoke all on public.player_presence_days from public, anon, authenticated, service_role;

create index player_accepted_deposit_totals on public.deposit_requests (casino_id, player_id)
  include (requested_cents) where status = 'accepted';
create index player_accepted_withdrawal_totals on public.withdrawal_requests (casino_id, player_id)
  include (requested_cents) where status = 'accepted';

create function public.record_player_presence(target_casino uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  present_player uuid := auth.uid();
begin
  if not exists (
    select 1 from public.profiles p
    join public.casinos c on c.id = p.casino_id and c.status = 'active'
    where p.id = present_player and p.casino_id = target_casino and p.role = 'player'
  ) then return false; end if;
  insert into public.player_presence_days (casino_id, player_id, active_day)
  values (target_casino, present_player, (now() at time zone 'America/Asuncion')::date)
  on conflict do nothing;
  return true;
end;
$$;
revoke all on function public.record_player_presence(uuid) from public, anon, authenticated;
grant execute on function public.record_player_presence(uuid) to authenticated;

create function public.house_player_statistics(target_casino uuid, target_player uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with authorized as materialized (
    select p.id, (now() at time zone 'America/Asuncion')::date as today
    from public.profiles p
    where public.can_operate_house(target_casino)
      and p.id = target_player and p.role = 'player' and p.casino_id = target_casino
  ), active_days as (
    select d.active_day
    from authorized a
    join public.player_presence_days d on d.casino_id = target_casino and d.player_id = a.id
    union
    select (coalesce(r.settled_at, r.created_at) at time zone 'America/Asuncion')::date
    from authorized a
    join public.game_rounds r on r.casino_id = target_casino and r.player_id = a.id and r.status = 'settled'
  ), numbered_days as (
    select active_day, active_day - row_number() over (order by active_day)::integer as streak
    from active_days
  ), streaks as materialized (
    select count(*)::integer as days, min(active_day) as starts, max(active_day) as ends
    from numbered_days group by streak
  ), chart_window as (
    select id, (today - 29)::timestamp at time zone 'America/Asuncion' as starts from authorized
  ), recent_rounds as materialized (
    select r.settled_at as played_at, w.starts as window_start
    from chart_window w
    join public.game_rounds r on r.casino_id = target_casino and r.player_id = w.id and r.status = 'settled'
      and r.settled_at between w.starts - interval '5 minutes' and now()
    union all
    select r.created_at, w.starts
    from chart_window w
    join public.game_rounds r on r.casino_id = target_casino and r.player_id = w.id and r.status = 'settled'
      and r.settled_at is null and r.created_at between w.starts - interval '5 minutes' and now()
  ), rounds_by_hour as (
    select extract(hour from played_at at time zone 'America/Asuncion')::integer as hour, count(*) as rounds
    from recent_rounds where played_at >= window_start group by 1
  ), round_gaps as (
    select played_at, window_start,
      lag(played_at) over (order by played_at) as previous_round
    from recent_rounds
  ), round_groups as (
    select played_at, window_start, count(*) filter (
      where previous_round is null or played_at - previous_round > interval '5 minutes'
    ) over (order by played_at) as play_group
    from round_gaps
  ), play_intervals as (
    select greatest(min(played_at), min(window_start)) as starts,
      least(max(played_at) + interval '1 minute', now()) as ends
    from round_groups group by play_group
  ), play_by_hour as (
    select extract(hour from h.hour_at at time zone 'America/Asuncion')::integer as hour,
      round(sum(extract(epoch from least(i.ends, h.hour_at + interval '1 hour') - greatest(i.starts, h.hour_at))))::integer as seconds
    from play_intervals i
    cross join lateral generate_series(
      date_trunc('hour', i.starts, 'America/Asuncion'), i.ends, interval '1 hour'
    ) h(hour_at)
    where i.starts < i.ends
    group by 1
  )
  select jsonb_build_object(
    'depositedCents', coalesce((
      select sum(d.requested_cents) from public.deposit_requests d
      where d.casino_id = target_casino and d.player_id = a.id and d.status = 'accepted'
    ), 0)::text,
    'withdrawnCents', coalesce((
      select sum(w.requested_cents) from public.withdrawal_requests w
      where w.casino_id = target_casino and w.player_id = a.id and w.status = 'accepted'
    ), 0)::text,
    'currentStreak', coalesce((select days from streaks where ends between a.today - 1 and a.today order by ends desc limit 1), 0),
    'bestStreak', (select jsonb_build_object('days', days, 'start', starts, 'end', ends)
      from streaks order by days desc, ends desc limit 1),
    'hours', (
      select jsonb_agg(jsonb_build_object(
        'hour', h.hour, 'rounds', coalesce(r.rounds, 0), 'seconds', coalesce(p.seconds, 0)
      ) order by h.hour)
      from generate_series(0, 23) h(hour)
      left join rounds_by_hour r on r.hour = h.hour
      left join play_by_hour p on p.hour = h.hour
    )
  )
  from authorized a;
$$;
revoke all on function public.house_player_statistics(uuid, uuid) from public, anon, authenticated;
grant execute on function public.house_player_statistics(uuid, uuid) to authenticated;
