-- Snapshot the eligible wager limit when a welcome bonus is awarded.
-- Previously awarded bonuses keep their original eligibility conditions.
alter table public.welcome_bonus_rules add column max_wager_cents bigint not null default 2000000
  check (max_wager_cents between 1 and 100000000);
alter table public.welcome_bonus_grants add column max_wager_cents bigint
  check (max_wager_cents between 1 and 100000000);

create function public.save_welcome_bonus_rules(target_casino uuid, is_enabled boolean, amount bigint, rollover integer, max_credit integer, days integer, max_wager bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_house(target_casino) or not exists
    (select 1 from public.casinos where id=target_casino and status='active') then return false; end if;
  if is_enabled is null or amount is null or amount not between 1 and 100000000
    or rollover is null or rollover not between 1 and 1000
    or max_credit is null or max_credit not between 1 and 100
    or days is null or days not between 1 and 365
    or max_wager is null or max_wager not between 1 and 100000000 then return false; end if;
  insert into public.welcome_bonus_rules(casino_id,enabled,amount_cents,rollover_multiplier,max_credit_multiplier,expiry_days,max_wager_cents)
    values(target_casino,is_enabled,amount,rollover,max_credit,days,max_wager)
  on conflict(casino_id) do update set enabled=excluded.enabled,amount_cents=excluded.amount_cents,
    rollover_multiplier=excluded.rollover_multiplier,max_credit_multiplier=excluded.max_credit_multiplier,expiry_days=excluded.expiry_days,
    max_wager_cents=excluded.max_wager_cents;
  return true;
end;
$$;
revoke all on function public.save_welcome_bonus_rules(uuid,boolean,bigint,integer,integer,integer,bigint) from public, anon, authenticated, service_role;
grant execute on function public.save_welcome_bonus_rules(uuid,boolean,bigint,integer,integer,integer,bigint) to authenticated;

create or replace function public.grant_welcome_bonus_after_verification()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  rule public.welcome_bonus_rules;
  grant_id uuid;
begin
  if new.role <> 'player' or new.verified_at is null or old.verified_at is not null then return new; end if;
  select * into rule from public.welcome_bonus_rules where casino_id=new.casino_id and enabled;
  if not found then return new; end if;
  insert into public.welcome_bonus_grants(casino_id,player_id,amount_cents,target_cents,max_credit_cents,expires_at,max_wager_cents)
    values(new.casino_id,new.id,rule.amount_cents,rule.amount_cents*rule.rollover_multiplier,
      rule.amount_cents*rule.max_credit_multiplier,clock_timestamp()+make_interval(days=>rule.expiry_days),rule.max_wager_cents)
    on conflict(casino_id,player_id) do nothing returning id into grant_id;
  if grant_id is not null then
    insert into public.ledger_entries(casino_id,player_id,kind,amount_cents,welcome_bonus_id)
      values(new.casino_id,new.id,'adjustment',rule.amount_cents,grant_id);
  end if;
  return new;
end;
$$;

create or replace function public.reconcile_welcome_bonus(target_casino uuid, target_player uuid)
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
    where r.welcome_bonus_id=promotion.id and r.status='settled' and r.settled_at <= promotion.expires_at
      and (promotion.max_wager_cents is null or r.bet_cents <= promotion.max_wager_cents);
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
