-- Each house sets the smallest deposit a player can request and how much a
-- player must have deposited before their first withdrawal. Zero turns either
-- rule off. Cashiers' manual deposits and withdrawals are not limited: the
-- cashier records money already handled in person.

create table public.house_cash_rules (
  casino_id uuid primary key references public.casinos(id),
  min_deposit_cents bigint not null default 0 check (min_deposit_cents between 0 and 100000000),
  first_withdrawal_deposit_cents bigint not null default 0 check (first_withdrawal_deposit_cents between 0 and 100000000),
  updated_at timestamptz not null default now()
);
alter table public.house_cash_rules enable row level security;
revoke all on public.house_cash_rules from public, anon, authenticated, service_role;
grant select on public.house_cash_rules to authenticated, service_role;
create policy house_cash_rules_read on public.house_cash_rules for select to authenticated
  using ((select public.can_operate_house(casino_id)));

create function public.save_house_cash_rules(target_casino uuid, min_deposit bigint, withdrawal_deposit bigint)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_house(target_casino)
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active') then return false; end if;
  insert into public.house_cash_rules (casino_id, min_deposit_cents, first_withdrawal_deposit_cents)
  values (target_casino, min_deposit, withdrawal_deposit)
  on conflict (casino_id) do update set
    min_deposit_cents = excluded.min_deposit_cents,
    first_withdrawal_deposit_cents = excluded.first_withdrawal_deposit_cents,
    updated_at = now();
  return true;
exception when check_violation or not_null_violation then
  return false;
end;
$$;
revoke all on function public.save_house_cash_rules(uuid, bigint, bigint) from public, anon, authenticated, service_role;
grant execute on function public.save_house_cash_rules(uuid, bigint, bigint) to authenticated;

-- What the player's pages show: the minimum, and how far they are from their first withdrawal.
create function public.player_cash_rules(target_casino uuid, target_player uuid)
returns table (min_deposit_cents bigint, first_withdrawal_deposit_cents bigint, deposited_cents bigint)
language sql stable security definer set search_path = '' as $$
  select coalesce(r.min_deposit_cents, 0), coalesce(r.first_withdrawal_deposit_cents, 0),
    coalesce((select sum(d.requested_cents) from public.deposit_requests d
      where d.casino_id = target_casino and d.player_id = target_player and d.status = 'accepted'), 0)::bigint
  from (select 1) one
  left join public.house_cash_rules r on r.casino_id = target_casino;
$$;
revoke all on function public.player_cash_rules(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.player_cash_rules(uuid, uuid) to service_role;

create function public.enforce_house_deposit_minimum()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.requested_cents < coalesce((select min_deposit_cents from public.house_cash_rules where casino_id = new.casino_id), 0) then
    raise sqlstate 'PT412' using message = 'Deposit below the house minimum';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_house_deposit_minimum() from public, anon, authenticated, service_role;
create trigger enforce_house_deposit_minimum before insert on public.deposit_requests
  for each row when (not new.is_manual) execute function public.enforce_house_deposit_minimum();

-- Counts every approved deposit, manual ones included: they are real money.
-- Approved deposits never go back, so once met the rule stays met.
create function public.require_first_withdrawal_deposit()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  required bigint := coalesce((select first_withdrawal_deposit_cents from public.house_cash_rules where casino_id = new.casino_id), 0);
begin
  if required > 0 and coalesce((
    select sum(requested_cents) from public.deposit_requests
    where casino_id = new.casino_id and player_id = new.player_id and status = 'accepted'
  ), 0) < required then
    raise sqlstate 'PT412' using message = 'Withdrawal needs an approved deposit';
  end if;
  return new;
end;
$$;
revoke all on function public.require_first_withdrawal_deposit() from public, anon, authenticated, service_role;
create trigger require_first_withdrawal_deposit before insert on public.withdrawal_requests
  for each row when (new.payout_method is distinct from 'manual') execute function public.require_first_withdrawal_deposit();
