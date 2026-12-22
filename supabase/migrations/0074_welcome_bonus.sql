-- A welcome promotion is a separate, temporary balance in the existing ledger.
create table public.welcome_bonus_rules (
  casino_id uuid primary key references public.casinos(id),
  enabled boolean not null default false,
  amount_cents bigint not null check (amount_cents between 1 and 100000000),
  rollover_multiplier integer not null check (rollover_multiplier between 1 and 1000),
  max_credit_multiplier integer not null check (max_credit_multiplier between 1 and 100),
  expiry_days integer not null check (expiry_days between 1 and 365)
);
create table public.welcome_bonus_grants (
  id uuid primary key default gen_random_uuid(),
  casino_id uuid not null references public.casinos(id),
  player_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  target_cents bigint not null check (target_cents > 0),
  max_credit_cents bigint not null check (max_credit_cents > 0),
  granted_at timestamptz not null default now(),
  expires_at timestamptz not null,
  status text not null default 'active' check (status in ('active','ready','completed','expired','exhausted')),
  played_cents bigint not null default 0 check (played_cents >= 0),
  credited_cents bigint not null default 0 check (credited_cents >= 0),
  ended_at timestamptz,
  foreign key (player_id, casino_id) references public.profiles(id, casino_id),
  unique (casino_id, player_id),
  unique (id, casino_id, player_id)
);
alter table public.welcome_bonus_rules enable row level security;
alter table public.welcome_bonus_grants enable row level security;
revoke all on public.welcome_bonus_rules, public.welcome_bonus_grants from public, anon, authenticated, service_role;
grant select on public.welcome_bonus_rules, public.welcome_bonus_grants to authenticated, service_role;
create policy welcome_rules_read on public.welcome_bonus_rules for select to authenticated
  using (public.can_manage_house(casino_id) or (public.current_role()='player' and casino_id=public.current_casino_id()));
create policy welcome_grants_read on public.welcome_bonus_grants for select to authenticated
  using (public.can_operate_house(casino_id) or (player_id=auth.uid() and casino_id=public.current_casino_id()));

alter table public.game_rounds add column welcome_bonus_id uuid,
  add foreign key (welcome_bonus_id, casino_id, player_id) references public.welcome_bonus_grants(id, casino_id, player_id);
alter table public.ledger_entries add column welcome_bonus_id uuid,
  add foreign key (welcome_bonus_id, casino_id, player_id) references public.welcome_bonus_grants(id, casino_id, player_id);
create index welcome_rounds on public.game_rounds(welcome_bonus_id, status) where welcome_bonus_id is not null;
create index welcome_entries on public.ledger_entries(welcome_bonus_id) where welcome_bonus_id is not null;

create function public.save_welcome_bonus_rules(target_casino uuid, is_enabled boolean, amount bigint, rollover integer, max_credit integer, days integer)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_house(target_casino) or not exists
    (select 1 from public.casinos where id=target_casino and status='active') then return false; end if;
  if is_enabled is null or amount is null or amount not between 1 and 100000000
    or rollover is null or rollover not between 1 and 1000
    or max_credit is null or max_credit not between 1 and 100
    or days is null or days not between 1 and 365 then return false; end if;
  insert into public.welcome_bonus_rules(casino_id,enabled,amount_cents,rollover_multiplier,max_credit_multiplier,expiry_days)
    values(target_casino,is_enabled,amount,rollover,max_credit,days)
  on conflict(casino_id) do update set enabled=excluded.enabled,amount_cents=excluded.amount_cents,
    rollover_multiplier=excluded.rollover_multiplier,max_credit_multiplier=excluded.max_credit_multiplier,expiry_days=excluded.expiry_days;
  return true;
end;
$$;
revoke all on function public.save_welcome_bonus_rules(uuid,boolean,bigint,integer,integer,integer) from public, anon, authenticated, service_role;
grant execute on function public.save_welcome_bonus_rules(uuid,boolean,bigint,integer,integer,integer) to authenticated;

-- Only actual credits consume the treasury; tagged promotional credits are temporary.
create or replace function public.debit_house_chip_account()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare available numeric;
begin
  if new.welcome_bonus_id is not null then return new; end if;
  perform 1 from public.casinos where id = new.casino_id for no key update;
  select coalesce(sum(amount_cents),0) into available from public.house_chip_entries where casino_id=new.casino_id;
  if available < new.amount_cents then raise sqlstate 'PT422' using message='Saldo de fichas insuficiente en la casa'; end if;
  insert into public.house_chip_entries(casino_id,amount_cents,actor_id,player_entry_id)
    values(new.casino_id,-new.amount_cents,new.adjustment_actor,new.id);
  return new;
end;
$$;

create function public.grant_welcome_bonus_after_verification()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  rule public.welcome_bonus_rules;
  grant_id uuid;
begin
  if new.role <> 'player' or new.verified_at is null or old.verified_at is not null then return new; end if;
  select * into rule from public.welcome_bonus_rules where casino_id=new.casino_id and enabled;
  if not found then return new; end if;
  insert into public.welcome_bonus_grants(casino_id,player_id,amount_cents,target_cents,max_credit_cents,expires_at)
    values(new.casino_id,new.id,rule.amount_cents,rule.amount_cents*rule.rollover_multiplier,
      rule.amount_cents*rule.max_credit_multiplier,clock_timestamp()+make_interval(days=>rule.expiry_days))
    on conflict(casino_id,player_id) do nothing returning id into grant_id;
  if grant_id is not null then
    insert into public.ledger_entries(casino_id,player_id,kind,amount_cents,welcome_bonus_id)
      values(new.casino_id,new.id,'adjustment',rule.amount_cents,grant_id);
  end if;
  return new;
end;
$$;
revoke all on function public.grant_welcome_bonus_after_verification() from public, anon, authenticated;
create trigger grant_welcome_bonus after update of verified_at on public.profiles
  for each row execute function public.grant_welcome_bonus_after_verification();

-- Allocate a whole wager to one balance. Existing free spins and jackpot awards inherit the originating paid round.
create function public.tag_welcome_game_round()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  promotion public.welcome_bonus_grants;
  promo_balance bigint;
  real_balance bigint;
begin
  if new.bet_cents = 0 then
    if new.detail->>'sourceRoundId' is not null then
      select welcome_bonus_id into new.welcome_bonus_id from public.game_rounds
        where id::text=new.detail->>'sourceRoundId' and casino_id=new.casino_id and player_id=new.player_id and game_id=new.game_id;
    else
      select welcome_bonus_id into new.welcome_bonus_id from public.game_rounds
        where casino_id=new.casino_id and player_id=new.player_id and game_id=new.game_id and bet_cents>0
        order by created_at desc, id desc limit 1;
    end if;
    return new;
  end if;
  select * into promotion from public.welcome_bonus_grants
    where casino_id=new.casino_id and player_id=new.player_id and status='active'
      and expires_at > clock_timestamp() and played_cents < target_cents for update;
  if found then
    select coalesce(sum(amount_cents),0) into promo_balance from public.ledger_entries where welcome_bonus_id=promotion.id;
    if promo_balance >= new.bet_cents then
      new.welcome_bonus_id := promotion.id;
      return new;
    end if;
  end if;
  select coalesce(sum(amount_cents),0) into real_balance from public.ledger_entries
    where casino_id=new.casino_id and player_id=new.player_id and welcome_bonus_id is null;
  if real_balance < new.bet_cents then raise exception 'No hay fichas suficientes.'; end if;
  return new;
end;
$$;
revoke all on function public.tag_welcome_game_round() from public, anon, authenticated;
create trigger tag_welcome_game_round before insert on public.game_rounds
  for each row execute function public.tag_welcome_game_round();

create function public.tag_welcome_ledger_entry()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.game_round_id is not null and new.kind in ('stake','win') then
    select welcome_bonus_id into new.welcome_bonus_id from public.game_rounds
      where id=new.game_round_id and casino_id=new.casino_id and player_id=new.player_id;
  end if;
  return new;
end;
$$;
revoke all on function public.tag_welcome_ledger_entry() from public, anon, authenticated;
create trigger tag_welcome_ledger_entry before insert on public.ledger_entries
  for each row execute function public.tag_welcome_ledger_entry();

-- A payout from a promotion that expired after the wager cannot become real funds.
create function public.discard_closed_welcome_prize()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.welcome_bonus_grants where id=new.welcome_bonus_id and status in ('expired','completed','exhausted')) then
    insert into public.ledger_entries(casino_id,player_id,kind,amount_cents,welcome_bonus_id)
      values(new.casino_id,new.player_id,'adjustment',-new.amount_cents,new.welcome_bonus_id);
  end if;
  return new;
end;
$$;
revoke all on function public.discard_closed_welcome_prize() from public, anon, authenticated;
create trigger discard_closed_welcome_prize after insert on public.ledger_entries
  for each row when (new.kind='win' and new.welcome_bonus_id is not null and new.amount_cents>0)
  execute function public.discard_closed_welcome_prize();

create function public.reconcile_welcome_bonus(target_casino uuid, target_player uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  promotion public.welcome_bonus_grants;
  promo_balance bigint;
  wagered bigint;
  credit bigint;
  treasury numeric;
  pending boolean;
  final_status text;
begin
  perform 1 from public.profiles where id=target_player and casino_id=target_casino and role='player' for update;
  if not found then return; end if;
  select * into promotion from public.welcome_bonus_grants
    where casino_id=target_casino and player_id=target_player and status in ('active','ready') for update;
  if not found then return; end if;
  select coalesce(sum(amount_cents),0) into promo_balance from public.ledger_entries where welcome_bonus_id=promotion.id;
  select coalesce(sum(r.bet_cents),0) into wagered from public.game_rounds r
    where r.welcome_bonus_id=promotion.id and r.status='settled' and r.settled_at <= promotion.expires_at;
  update public.welcome_bonus_grants set played_cents=wagered where id=promotion.id;

  select exists(select 1 from public.game_rounds where welcome_bonus_id=promotion.id and status='open')
    or exists (
      select 1 from public.player_slot_states s
      join lateral (
        select r.welcome_bonus_id from public.game_rounds r
        where r.casino_id=s.casino_id and r.player_id=s.player_id and r.game_id=s.game_id and r.bet_cents>0
        order by r.created_at desc,r.id desc limit 1
      ) origin on origin.welcome_bonus_id=promotion.id
      where s.casino_id=target_casino and s.player_id=target_player and (s.free_spins>0 or s.pending_bonus_cents is not null)
    )
    or exists (
      select 1 from public.jokers_cash_jackpots j join public.game_rounds r on r.id=j.source_round_id
      where r.welcome_bonus_id=promotion.id and j.winner_multiplier is null
    ) into pending;

  if promotion.status='ready' then
    final_status := 'completed';
  elsif clock_timestamp() >= promotion.expires_at then
    final_status := 'expired';
  elsif pending then
    return;
  elsif wagered >= promotion.target_cents then
    final_status := 'completed';
  elsif promo_balance <= 0 then
    final_status := 'exhausted';
  else return; end if;

  credit := case when final_status='completed' then least(greatest(promo_balance,0),promotion.max_credit_cents) else 0 end;
  if credit>0 then
    perform 1 from public.casinos where id=target_casino for no key update;
    select coalesce(sum(amount_cents),0) into treasury from public.house_chip_entries where casino_id=target_casino;
    if treasury<credit then
      update public.welcome_bonus_grants set status='ready' where id=promotion.id;
      return;
    end if;
  end if;
  if promo_balance>0 then
    insert into public.ledger_entries(casino_id,player_id,kind,amount_cents,welcome_bonus_id)
      values(target_casino,target_player,'adjustment',-promo_balance,promotion.id);
  end if;
  if credit>0 then
    insert into public.ledger_entries(casino_id,player_id,kind,amount_cents,adjustment_ref)
      values(target_casino,target_player,'adjustment',credit,promotion.id);
  end if;
  update public.welcome_bonus_grants set status=final_status,credited_cents=credit,ended_at=clock_timestamp() where id=promotion.id;
end;
$$;
revoke all on function public.reconcile_welcome_bonus(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.reconcile_welcome_bonus(uuid,uuid) to service_role;

-- Calculate withdrawable chips solely from the real ledger. Promotional chips are available for play.
create or replace function public.read_player_wallet(target_casino uuid, target_player uuid)
returns table(total_cents bigint, withdrawable_cents bigint)
language plpgsql stable security invoker set search_path = '' as $$
declare
  entry record;
  real_total bigint := 0;
begin
  if current_user <> 'service_role' then
    if not (public.can_operate_house(target_casino) or coalesce(
      target_player=auth.uid() and target_casino=public.current_casino_id(),false)) then return; end if;
  end if;
  total_cents := 0;
  withdrawable_cents := 0;
  for entry in select kind,amount_cents,welcome_bonus_id from public.ledger_entries
    where casino_id=target_casino and player_id=target_player order by created_at,ledger_position
  loop
    total_cents := total_cents + entry.amount_cents;
    if entry.welcome_bonus_id is not null then continue; end if;
    real_total := real_total + entry.amount_cents;
    if (entry.kind='win' and entry.amount_cents>0) or entry.kind='withdrawal' then
      withdrawable_cents := withdrawable_cents + entry.amount_cents;
    end if;
    withdrawable_cents := greatest(0,least(real_total,withdrawable_cents));
  end loop;
  total_cents := real_total + coalesce((
    select sum(l.amount_cents) from public.ledger_entries l
    join public.welcome_bonus_grants g on g.id=l.welcome_bonus_id
    where g.casino_id=target_casino and g.player_id=target_player and g.status='active' and g.expires_at>now()
  ),0);
  return next;
end;
$$;

create function public.refresh_welcome_wallet(target_casino uuid,target_player uuid)
returns table(total_cents bigint,withdrawable_cents bigint,welcome_bonus jsonb)
language plpgsql security invoker set search_path = '' as $$
begin
  perform public.reconcile_welcome_bonus(target_casino,target_player);
  return query select w.total_cents,w.withdrawable_cents,(
    select to_jsonb(g) || jsonb_build_object('balance_cents',(
      select coalesce(sum(l.amount_cents),0) from public.ledger_entries l where l.welcome_bonus_id=g.id))
    from public.welcome_bonus_grants g where g.casino_id=target_casino and g.player_id=target_player
  ) from public.read_player_wallet(target_casino,target_player) w;
end;
$$;
revoke all on function public.refresh_welcome_wallet(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.refresh_welcome_wallet(uuid,uuid) to service_role;

create or replace function public.cashback_period_totals(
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
      and l.kind in ('stake', 'win') and l.welcome_bonus_id is null
  )
  select stakes, prizes, greatest(stakes - prizes, 0),
    case when stakes >= coalesce(minimum, 0) then floor(greatest(stakes - prizes, 0) * rate / 10000) else 0 end
  from totals;
$$;
revoke all on function public.cashback_period_totals(uuid, uuid, timestamp, timestamp, integer, bigint)
  from public, anon, authenticated;
grant execute on function public.cashback_period_totals(uuid, uuid, timestamp, timestamp, integer, bigint) to service_role;


create or replace function public.house_monthly_results(target_casino uuid)
returns table (
  month_start timestamptz,
  game_net_cents text,
  paid_withdrawal_cents text,
  deposit_bonus_cents text
)
language sql stable security invoker set search_path = '' as $$
  with local_month as (
    select date_trunc('month', now() at time zone 'America/Asuncion') as first_day
  ),
  bounds as (
    select first_day at time zone 'America/Asuncion' as starts_at,
      (first_day + interval '1 month') at time zone 'America/Asuncion' as ends_at
    from local_month
    where public.can_manage_house(target_casino)
  )
  select b.starts_at,
    (
      select coalesce(-sum(l.amount_cents), 0)::text
      from public.game_rounds r
      join public.ledger_entries l on l.game_round_id = r.id
        and l.casino_id = r.casino_id and l.player_id = r.player_id
      where r.casino_id = target_casino and r.status = 'settled'
        and coalesce(r.settled_at, r.created_at) >= b.starts_at
        and coalesce(r.settled_at, r.created_at) < b.ends_at
        and l.kind in ('stake', 'win') and l.welcome_bonus_id is null
    ),
    (
      select coalesce(sum(w.requested_cents), 0)::text
      from public.withdrawal_requests w
      where w.casino_id = target_casino and w.status = 'accepted'
        and w.reviewed_at >= b.starts_at and w.reviewed_at < b.ends_at
    ),
    (
      select coalesce(sum(d.bonus_cents), 0)::text
      from public.deposit_requests d
      where d.casino_id = target_casino and d.status = 'accepted' and d.bonus_cents > 0
        and d.reviewed_at >= b.starts_at and d.reviewed_at < b.ends_at
    )
  from bounds b;
$$;
revoke all on function public.house_monthly_results(uuid) from public, anon, authenticated;
grant execute on function public.house_monthly_results(uuid) to authenticated;

create or replace function public.home_chip_summaries()
returns table (
  casino_id uuid,
  casino_name text,
  credited_cents bigint,
  player_balance_cents bigint,
  net_play_cents bigint
)
language sql stable security invoker set search_path = '' as $$
  select
    c.id,
    c.name,
    coalesce(sum(l.amount_cents) filter (where l.kind = 'adjustment' and l.amount_cents > 0), 0)::bigint,
    coalesce(sum(l.amount_cents), 0)::bigint,
    coalesce(-sum(l.amount_cents) filter (where l.kind in ('stake', 'win')), 0)::bigint
  from public.casinos c
  left join public.ledger_entries l on l.casino_id = c.id and l.welcome_bonus_id is null
  where (select public.current_role()) = 'superadmin'
  group by c.id, c.name
  order by c.name, c.id;
$$;

revoke all on function public.home_chip_summaries() from public, anon;
grant execute on function public.home_chip_summaries() to authenticated;

-- Reconcile before and after the existing game transaction, including retried requests.
create function public.play_house_with_welcome(game_operation text, payload jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  casino uuid := (payload->>'target_casino')::uuid;
  player uuid := (payload->>'target_player')::uuid;
  result jsonb;
  balance bigint;
begin
  perform public.reconcile_welcome_bonus(casino,player);
  case game_operation
    when 'settle_house_slot' then
      result := to_jsonb(public.settle_house_slot(
        (payload->>'target_casino')::uuid,
        (payload->>'target_player')::uuid,
        (payload->>'target_game')::uuid,
        (payload->>'target_version')::uuid,
        (payload->>'target_round')::uuid,
        (payload->>'stake_cents')::bigint,
        (payload->>'payout_cents')::bigint,
        (payload->>'expected_free')::integer,
        (payload->>'expected_pending')::bigint,
        (payload->>'next_free')::integer,
        (payload->>'next_feature_bet')::bigint,
        (payload->>'next_feature_rtp')::integer,
        (payload->>'next_pending')::bigint,
        payload->'round_detail'));
    when 'settle_house_bonus' then
      result := to_jsonb(public.settle_house_bonus(
        (payload->>'target_casino')::uuid,
        (payload->>'target_player')::uuid,
        (payload->>'target_game')::uuid,
        (payload->>'target_version')::uuid,
        (payload->>'target_round')::uuid,
        payload->'round_detail'));
    when 'settle_house_roulette' then
      result := to_jsonb(public.settle_house_roulette(
        (payload->>'target_casino')::uuid,
        (payload->>'target_player')::uuid,
        (payload->>'target_game')::uuid,
        (payload->>'target_version')::uuid,
        (payload->>'target_round')::uuid,
        (payload->>'stake_cents')::bigint,
        (payload->>'payout_cents')::bigint,
        payload->'round_detail'));
    when 'apply_house_mines_round' then
      result := to_jsonb(public.apply_house_mines_round(
        (payload->>'target_casino')::uuid,
        (payload->>'target_player')::uuid,
        (payload->>'target_game')::uuid,
        (payload->>'target_version')::uuid,
        (payload->>'target_round')::uuid,
        (payload->>'expected_revision')::integer,
        payload->'next_state'));
    when 'apply_house_road_round' then
      result := to_jsonb(public.apply_house_road_round(
        (payload->>'target_casino')::uuid,
        (payload->>'target_player')::uuid,
        (payload->>'target_game')::uuid,
        (payload->>'target_version')::uuid,
        (payload->>'target_round')::uuid,
        (payload->>'operation')::text,
        (payload->>'expected_step')::integer,
        (payload->>'wager_cents')::bigint,
        (payload->>'risk_level')::text,
        (payload->>'roll')::integer));
    when 'settle_house_dice' then
      result := to_jsonb(public.settle_house_dice(
        (payload->>'target_casino')::uuid,
        (payload->>'target_player')::uuid,
        (payload->>'target_game')::uuid,
        (payload->>'target_version')::uuid,
        (payload->>'target_round')::uuid,
        (payload->>'wager_cents')::bigint,
        (payload->>'prediction')::text,
        (payload->>'first_die')::integer,
        (payload->>'second_die')::integer));
    when 'reveal_jokers_cash_jackpot' then
      result := to_jsonb(public.reveal_jokers_cash_jackpot(
        (payload->>'target_casino')::uuid,
        (payload->>'target_player')::uuid,
        (payload->>'target_game')::uuid,
        (payload->>'target_round')::uuid,
        (payload->>'target_cell')::integer));

    else raise exception 'Operación no autorizada';
  end case;
  perform public.reconcile_welcome_bonus(casino,player);
  select total_cents into balance from public.read_player_wallet(casino,player);
  if result is null or balance is null then return result; end if;
  if game_operation='apply_house_mines_round' then return to_jsonb(balance); end if;
  if game_operation='apply_house_road_round' then return jsonb_set(result,'{balance}',to_jsonb(balance)); end if;
  return jsonb_set(result,'{balanceCents}',to_jsonb(balance));
end;
$$;
revoke all on function public.play_house_with_welcome(text,jsonb) from public, anon, authenticated;
grant execute on function public.play_house_with_welcome(text,jsonb) to service_role;

create function public.sweep_expired_welcome_bonuses()
returns void language plpgsql security definer set search_path = '' as $$
declare promotion record;
begin
  for promotion in select casino_id,player_id from public.welcome_bonus_grants
    where (status='active' and expires_at<=now()) or status='ready'
    order by expires_at limit 100
  loop
    perform public.reconcile_welcome_bonus(promotion.casino_id,promotion.player_id);
  end loop;
end;
$$;
revoke all on function public.sweep_expired_welcome_bonuses() from public, anon, authenticated;
grant execute on function public.sweep_expired_welcome_bonuses() to service_role;
create extension if not exists pg_cron;
select cron.schedule('homebet-welcome-bonus-expiry','* * * * *','select public.sweep_expired_welcome_bonuses()');


create function public.reconcile_welcome_round()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.reconcile_welcome_bonus(new.casino_id,new.player_id);
  return new;
end;
$$;
revoke all on function public.reconcile_welcome_round() from public, anon, authenticated;
create constraint trigger reconcile_welcome_round after insert or update of status on public.game_rounds
  deferrable initially deferred for each row when (new.welcome_bonus_id is not null)
  execute function public.reconcile_welcome_round();
