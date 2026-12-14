create table public.cashback_rules (
  id uuid primary key default gen_random_uuid(),
  casino_id uuid not null references public.casinos(id),
  enabled boolean not null,
  cadence text not null check (cadence in ('weekly', 'monthly')),
  rate_bps integer not null check (rate_bps between 1 and 10000),
  minimum_stake_cents bigint check (minimum_stake_cents between 0 and 10000000),
  starts_at timestamp not null,
  ends_at timestamp check (ends_at > starts_at),
  release_time time not null check (release_time < time '24:00'),
  effective_from timestamp not null,
  effective_until timestamp check (effective_until >= effective_from),
  unique (id, casino_id),
  unique (casino_id, effective_from)
);

create table public.cashback_claims (
  id uuid primary key default gen_random_uuid(),
  casino_id uuid not null references public.casinos(id),
  player_id uuid not null,
  rule_id uuid not null,
  period_start timestamp not null,
  amount_cents bigint not null check (amount_cents > 0),
  created_at timestamptz not null default now(),
  foreign key (player_id, casino_id) references public.profiles(id, casino_id),
  foreign key (rule_id, casino_id) references public.cashback_rules(id, casino_id),
  unique (casino_id, player_id, rule_id, period_start)
);

alter table public.cashback_rules enable row level security;
alter table public.cashback_claims enable row level security;
revoke all on public.cashback_rules, public.cashback_claims from public, anon, authenticated, service_role;
grant select on public.cashback_rules to authenticated, service_role;
grant select, insert on public.cashback_claims to service_role;
create policy cashback_rules_read on public.cashback_rules for select to authenticated
  using (public.can_manage_house(casino_id));

-- The settlement time follows the player lock, even when a game started its
-- database transaction immediately before the cashback cutoff.
alter table public.game_rounds add column settled_at timestamptz;
create function public.stamp_game_settlement()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.status = 'settled' and new.settled_at is null then
    new.settled_at := clock_timestamp();
  end if;
  return new;
end;
$$;
revoke all on function public.stamp_game_settlement() from public, anon, authenticated;
create trigger stamp_game_settlement before insert or update of status on public.game_rounds
for each row execute function public.stamp_game_settlement();
create index cashback_settled_rounds on public.game_rounds (casino_id, player_id, settled_at)
  where status = 'settled' and settled_at is not null;
create index cashback_round_ledger on public.ledger_entries (game_round_id)
  where kind in ('stake', 'win');

create function public.cashback_period_index(anchor timestamp, stride interval, local_time timestamp)
returns integer language sql immutable strict set search_path = '' as $$
  with rough as (
    select case when stride = interval '1 month'
      then ((extract(year from local_time) - extract(year from anchor)) * 12
        + extract(month from local_time) - extract(month from anchor))::integer
      else floor(extract(epoch from local_time - anchor) / 604800)::integer
    end as n
  )
  select n - case when anchor + n * stride > local_time then 1 else 0 end from rough;
$$;
revoke all on function public.cashback_period_index(timestamp, interval, timestamp) from public, anon, authenticated;
grant execute on function public.cashback_period_index(timestamp, interval, timestamp) to service_role;

create function public.save_cashback_rules(
  target_casino uuid, is_enabled boolean, frequency text, percentage_bps integer, minimum_cents bigint,
  start_local timestamp, end_local timestamp, release_local time
)
returns timestamp language plpgsql security definer set search_path = '' as $$
declare
  current_rule public.cashback_rules;
  local_now timestamp;
  effective timestamp;
  stride interval;
begin
  if not public.can_manage_house(target_casino)
    or is_enabled is null or frequency is null or frequency not in ('weekly', 'monthly')
    or percentage_bps is null or percentage_bps not between 1 and 10000
    or (minimum_cents is not null and minimum_cents not between 0 and 10000000)
    or start_local is null or not isfinite(start_local)
    or release_local is null or release_local >= time '24:00'
    or (end_local is not null and (not isfinite(end_local) or end_local <= start_local))
  then raise sqlstate 'PT400' using message = 'Reglas de cashback inválidas'; end if;

  perform 1 from public.casinos where id = target_casino and status = 'active' for no key update;
  if not found then raise sqlstate 'PT403' using message = 'Casa sin acceso'; end if;
  local_now := clock_timestamp() at time zone 'America/Asuncion';
  effective := local_now;

  select * into current_rule from public.cashback_rules
  where casino_id = target_casino and effective_from <= local_now
  order by effective_from desc limit 1;

  if current_rule.enabled and current_rule.starts_at <= local_now
    and (current_rule.ends_at is null or current_rule.ends_at > local_now) then
    stride := case when current_rule.cadence = 'weekly' then interval '1 week' else interval '1 month' end;
    effective := least(current_rule.ends_at,
      current_rule.starts_at + (public.cashback_period_index(current_rule.starts_at, stride, local_now) + 1) * stride);
  end if;

  if is_enabled and end_local is not null and end_local <= effective then
    raise sqlstate 'PT400' using message = 'El fin debe ser posterior a la entrada en vigencia';
  end if;

  delete from public.cashback_rules where casino_id = target_casino and effective_from > local_now;
  update public.cashback_rules set effective_until = effective where id = current_rule.id;

  -- The effective date clips the first period without changing its calendar anchor.
  insert into public.cashback_rules (
    casino_id, enabled, cadence, rate_bps, minimum_stake_cents, starts_at, ends_at, release_time, effective_from
  ) values (target_casino, is_enabled, frequency, percentage_bps, minimum_cents, start_local, end_local, release_local, effective);

  return effective;
end;
$$;
revoke all on function public.save_cashback_rules(uuid, boolean, text, integer, bigint, timestamp, timestamp, time)
  from public, anon, authenticated;
grant execute on function public.save_cashback_rules(uuid, boolean, text, integer, bigint, timestamp, timestamp, time)
  to authenticated;

create function public.available_cashback(target_casino uuid, target_player uuid, only_rule uuid default null, only_period timestamp default null)
returns table (rule_id uuid, period_start timestamp, period_end timestamp, amount_cents text)
language sql stable security invoker set search_path = '' as $$
  with rules as (
    select r.*, now() at time zone 'America/Asuncion' as local_now,
      case when r.cadence = 'weekly' then interval '1 week' else interval '1 month' end as stride
    from public.cashback_rules r
    join public.casinos c on c.id = r.casino_id and c.status = 'active'
    join public.profiles p on p.id = target_player and p.casino_id = c.id
      and p.role = 'player' and p.verified_at is not null
    where r.casino_id = target_casino and r.enabled and (only_rule is null or r.id = only_rule)
  ), periods as (
    select r.id, r.rate_bps, r.minimum_stake_cents, r.release_time, r.local_now,
      greatest(r.effective_from, r.starts_at + n * r.stride) as opens,
      least(r.effective_until, r.ends_at, r.starts_at + (n + 1) * r.stride) as closes
    from rules r
    cross join lateral generate_series(
      greatest(0, public.cashback_period_index(r.starts_at, r.stride, coalesce(only_period, r.effective_from))),
      public.cashback_period_index(r.starts_at, r.stride, least(r.local_now, r.effective_until, r.ends_at))
    ) as periods(n)
  ), eligible as (
    select p.* from periods p
    where p.opens < p.closes and p.closes <= p.local_now
      and (only_period is null or p.opens = only_period)
      and p.closes::date + p.release_time
        + case when p.release_time < p.closes::time then interval '1 day' else interval '0' end <= p.local_now
      and not exists (
        select 1 from public.cashback_claims c
        where c.casino_id = target_casino and c.player_id = target_player
          and c.rule_id = p.id and c.period_start = p.opens
      )
  )
  select e.id, e.opens, e.closes, reward.cents::text
  from eligible e
  cross join lateral (
    select
      coalesce(sum(-l.amount_cents) filter (where l.kind = 'stake'), 0) as stakes,
      coalesce(sum(l.amount_cents) filter (where l.kind = 'win'), 0) as prizes
    from public.game_rounds g
    join public.ledger_entries l on l.game_round_id = g.id and l.casino_id = g.casino_id and l.player_id = g.player_id
    where g.casino_id = target_casino and g.player_id = target_player and g.status = 'settled'
      and g.settled_at >= e.opens at time zone 'America/Asuncion'
      and g.settled_at < e.closes at time zone 'America/Asuncion'
      and l.kind in ('stake', 'win')
  ) ledger
  cross join lateral (select floor((ledger.stakes - ledger.prizes) * e.rate_bps / 10000) as cents) reward
  where ledger.stakes >= coalesce(e.minimum_stake_cents, 0) and reward.cents > 0
  order by e.opens desc
  limit 20;
$$;
revoke all on function public.available_cashback(uuid, uuid, uuid, timestamp) from public, anon, authenticated;
grant execute on function public.available_cashback(uuid, uuid, uuid, timestamp) to service_role;

create function public.claim_cashback(target_casino uuid, target_player uuid, target_rule uuid, target_period timestamp)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  reward bigint;
  claim_id uuid;
begin
  if target_rule is null or target_period is null then return null; end if;
  perform 1 from public.profiles
  where id = target_player and casino_id = target_casino and role = 'player' and verified_at is not null
  for no key update;
  if not found then return null; end if;

  select amount_cents into reward from public.cashback_claims
  where casino_id = target_casino and player_id = target_player and rule_id = target_rule and period_start = target_period;
  if found then return reward::text; end if;

  select amount_cents::bigint into reward
  from public.available_cashback(target_casino, target_player, target_rule, target_period);
  if not found then return null; end if;
  insert into public.cashback_claims (casino_id, player_id, rule_id, period_start, amount_cents)
  values (target_casino, target_player, target_rule, target_period, reward)
  returning id into claim_id;
  -- A positive adjustment funds playable chips and debits the house treasury.
  insert into public.ledger_entries (casino_id, player_id, kind, amount_cents, adjustment_ref, created_at)
  values (target_casino, target_player, 'adjustment', reward, claim_id, clock_timestamp());
  return reward::text;
end;
$$;
revoke all on function public.claim_cashback(uuid, uuid, uuid, timestamp) from public, anon, authenticated;
grant execute on function public.claim_cashback(uuid, uuid, uuid, timestamp) to service_role;
