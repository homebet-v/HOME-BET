create function public.cashback_periods(
  target_casino uuid, first_at timestamp, last_at timestamp, only_rule uuid
)
returns table (
  rule_id uuid, period_start timestamp, period_end timestamp, release_at timestamp,
  enabled boolean, cadence text, rate_bps integer, minimum_stake_cents bigint
)
language sql stable security invoker set search_path = '' as $$
  with rules as (
    select r.*, case when r.cadence = 'weekly' then interval '1 week' else interval '1 month' end as stride
    from public.cashback_rules r
    where r.casino_id = target_casino and (only_rule is null or r.id = only_rule)
  ), periods as (
    select r.id, r.enabled, r.cadence, r.rate_bps, r.minimum_stake_cents, r.release_time,
      greatest(r.effective_from, r.starts_at + n * r.stride) as opens,
      least(r.effective_until, r.ends_at, r.starts_at + (n + 1) * r.stride) as closes
    from rules r
    cross join lateral generate_series(
      greatest(0, public.cashback_period_index(r.starts_at, r.stride, greatest(first_at, r.effective_from))),
      public.cashback_period_index(r.starts_at, r.stride, least(last_at, r.effective_until, r.ends_at))
    ) as periods(n)
  )
  select id, opens, closes,
    closes::date + release_time + case when release_time < closes::time then interval '1 day' else interval '0' end,
    enabled, cadence, rate_bps, minimum_stake_cents
  from periods
  where opens < closes and opens <= last_at and (first_at is null or closes > first_at);
$$;
revoke all on function public.cashback_periods(uuid, timestamp, timestamp, uuid) from public, anon, authenticated;
grant execute on function public.cashback_periods(uuid, timestamp, timestamp, uuid) to service_role;

create function public.cashback_period_totals(
  target_casino uuid, target_player uuid, opens timestamp, closes timestamp, rate integer, minimum bigint
)
returns table (stakes numeric, prizes numeric, loss numeric, reward numeric)
language sql stable security invoker set search_path = '' as $$
  with totals as (
    select coalesce(sum(-l.amount_cents) filter (where l.kind = 'stake'), 0) as stakes,
      coalesce(sum(l.amount_cents) filter (where l.kind = 'win'), 0) as prizes
    from public.game_rounds g
    join public.ledger_entries l on l.game_round_id = g.id and l.casino_id = g.casino_id and l.player_id = g.player_id
    where g.casino_id = target_casino and g.player_id = target_player and g.status = 'settled'
      and g.settled_at >= opens at time zone 'America/Asuncion'
      and g.settled_at < closes at time zone 'America/Asuncion'
      and l.kind in ('stake', 'win')
  )
  select stakes, prizes, greatest(stakes - prizes, 0),
    case when stakes >= coalesce(minimum, 0) then floor(greatest(stakes - prizes, 0) * rate / 10000) else 0 end
  from totals;
$$;
revoke all on function public.cashback_period_totals(uuid, uuid, timestamp, timestamp, integer, bigint)
  from public, anon, authenticated;
grant execute on function public.cashback_period_totals(uuid, uuid, timestamp, timestamp, integer, bigint) to service_role;

create or replace function public.available_cashback(
  target_casino uuid, target_player uuid, only_rule uuid default null, only_period timestamp default null
)
returns table (rule_id uuid, period_start timestamp, period_end timestamp, amount_cents text)
language sql stable security invoker set search_path = '' as $$
  with eligible as materialized (
    select p.*
    from public.casinos c
    join public.profiles u on u.id = target_player and u.casino_id = c.id
      and u.role = 'player' and u.verified_at is not null
    cross join lateral public.cashback_periods(
      c.id, only_period, least(only_period, now() at time zone 'America/Asuncion'), only_rule
    ) p
    where c.id = target_casino and c.status = 'active' and p.enabled
      and p.release_at <= now() at time zone 'America/Asuncion'
      and (only_period is null or p.period_start = only_period)
      and not exists (
        select 1 from public.cashback_claims claim
        where claim.casino_id = c.id and claim.player_id = u.id
          and claim.rule_id = p.rule_id and claim.period_start = p.period_start
      )
  )
  select e.rule_id, e.period_start, e.period_end, t.reward::text
  from eligible e
  cross join lateral public.cashback_period_totals(
    target_casino, target_player, e.period_start, e.period_end, e.rate_bps, e.minimum_stake_cents
  ) t
  where t.reward > 0
  order by e.period_start desc
  limit 20;
$$;

create function public.house_player_cashback_history(
  target_casino uuid, target_player uuid, target_date date default null, row_offset integer default 0
)
returns table (
  rule_id uuid, period_start timestamp, period_end timestamp, release_at timestamp, cadence text,
  rate_bps integer, minimum_stake_cents text, stakes_cents text, prizes_cents text, loss_cents text,
  amount_cents text, claimed_at timestamptz, status text, is_current boolean
)
language sql stable security definer set search_path = '' as $$
  with authorized as materialized (
    select p.id, p.created_at at time zone 'America/Asuncion' as registered,
      p.verified_at, c.status as house_status, now() at time zone 'America/Asuncion' as local_now
    from public.profiles p
    join public.casinos c on c.id = p.casino_id
    where public.can_operate_house(target_casino)
      and p.casino_id = target_casino and p.id = target_player and p.role = 'player'
      and (target_date is null or target_date between (p.created_at at time zone 'America/Asuncion')::date
        and (now() at time zone 'America/Asuncion')::date)
  ), page as materialized (
    select p.*, a.verified_at, a.house_status, a.local_now
    from authorized a
    cross join lateral public.cashback_periods(
      target_casino, greatest(a.registered, target_date::timestamp),
      least(a.local_now, target_date::timestamp + interval '1 day'), null
    ) p
    where target_date is null or p.period_start < target_date + 1
    order by p.period_start desc, p.rule_id
    limit 11 offset greatest(row_offset, 0)
  )
  select p.rule_id, p.period_start, p.period_end, p.release_at, p.cadence, p.rate_bps,
    p.minimum_stake_cents::text, t.stakes::text, t.prizes::text, t.loss::text,
    coalesce(claim.amount_cents, case when p.enabled then t.reward else 0 end)::text,
    claim.created_at,
    case
      when claim.id is not null then 'claimed'
      when not p.enabled then 'disabled'
      when p.period_end > p.local_now then 'active'
      when t.stakes = 0 then 'no_play'
      when t.stakes < coalesce(p.minimum_stake_cents, 0) then 'below_minimum'
      when t.loss = 0 then 'no_loss'
      when t.reward = 0 then 'below_unit'
      when p.release_at > p.local_now then 'scheduled'
      when p.verified_at is null then 'unverified'
      when p.house_status <> 'active' then 'house_suspended'
      else 'available'
    end,
    p.period_end > p.local_now
  from page p
  left join public.cashback_claims claim on claim.casino_id = target_casino and claim.player_id = target_player
    and claim.rule_id = p.rule_id and claim.period_start = p.period_start
  cross join lateral public.cashback_period_totals(
    target_casino, target_player, p.period_start, least(p.period_end, p.local_now), p.rate_bps, p.minimum_stake_cents
  ) t
  order by p.period_start desc, p.rule_id;
$$;
revoke all on function public.house_player_cashback_history(uuid, uuid, date, integer) from public, anon, authenticated;
grant execute on function public.house_player_cashback_history(uuid, uuid, date, integer) to authenticated;
