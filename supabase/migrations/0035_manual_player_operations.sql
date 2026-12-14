alter table public.deposit_requests add column is_manual boolean not null default false;
alter table public.withdrawal_requests
  drop constraint withdrawal_requests_payout_method_check,
  add constraint withdrawal_requests_payout_method_check check (payout_method in ('alias', 'bank', 'manual'));

-- The restrictions trigger locks the player before this check. Recheck here so
-- a competing withdrawal or game cannot spend the same balance.
create function public.validate_withdrawal_balance()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  available bigint;
begin
  select withdrawable_cents into available
  from public.read_player_wallet(new.casino_id, new.player_id);
  if available is null or new.requested_cents > available then
    raise sqlstate 'PT409' using message = 'Saldo retirable insuficiente';
  end if;
  return new;
end;
$$;

revoke all on function public.validate_withdrawal_balance() from public, anon, authenticated;
grant execute on function public.validate_withdrawal_balance() to service_role;

create trigger validate_withdrawal_balance before insert on public.withdrawal_requests
for each row execute function public.validate_withdrawal_balance();

create function public.record_manual_player_operation(
  target_casino uuid, target_player uuid, actor_id uuid, request_ref uuid, operation text, cents bigint
)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  verified timestamptz;
  recorded boolean;
begin
  if request_ref is null or cents is null or cents not between 1 and 100000000
    or operation is null or operation not in ('deposit', 'withdrawal')
    or not (exists (
      select 1 from public.profiles a
      join public.casinos c on c.id = target_casino and c.status = 'active'
      where a.id = actor_id and (a.role = 'superadmin' or (a.role = 'casino_admin' and a.casino_id = c.id))
    ) or public.active_internal_cashier(target_casino, actor_id))
  then return 'denied'; end if;

  select verified_at into verified
  from public.profiles
  where id = target_player and casino_id = target_casino and role = 'player'
  for no key update;
  if not found then return 'denied'; end if;

  if operation = 'deposit' then
    if not exists (select 1 from public.deposit_requests where id = request_ref) then
      insert into public.deposit_requests (
        id, casino_id, player_id, requested_cents, receipt_path, status, claimed_by, is_manual
      ) values (request_ref, target_casino, target_player, cents, '', 'reviewing', actor_id, true)
      on conflict (id) do nothing
      returning true into recorded;
    end if;
    if recorded then
      -- Uses the existing treasury debit and player deposit notice.
      if not public.review_player_deposit(target_casino, request_ref, actor_id, 'accepted', '') then
        raise exception 'Manual deposit could not be credited';
      end if;
    end if;

    return case when exists (
      select 1 from public.deposit_requests
      where id = request_ref and casino_id = target_casino and player_id = target_player
        and requested_cents = cents and claimed_by = actor_id and status = 'accepted' and is_manual
    ) then 'saved' else 'conflict' end;
  end if;

  if exists (select 1 from public.withdrawal_requests where id = request_ref) then
    return case when exists (
      select 1 from public.withdrawal_requests
      where id = request_ref and casino_id = target_casino and player_id = target_player
        and requested_cents = cents and claimed_by = actor_id and status = 'accepted' and payout_method = 'manual'
    ) then 'saved' else 'conflict' end;
  end if;
  if verified is null then return 'unverified'; end if;

  if exists (
    select 1 from public.withdrawal_requests
    where casino_id = target_casino and player_id = target_player and status in ('pending', 'reviewing')
  ) then return 'open'; end if;

  insert into public.withdrawal_requests (
    id, casino_id, player_id, requested_cents, destination, status, claimed_by, reviewed_at, payout_method
  ) values (request_ref, target_casino, target_player, cents, 'Retiro manual', 'accepted', actor_id, clock_timestamp(), 'manual');

  insert into public.ledger_entries (casino_id, player_id, kind, amount_cents, adjustment_actor, adjustment_ref, created_at)
  values (target_casino, target_player, 'withdrawal', -cents, actor_id, request_ref, clock_timestamp());
  return 'saved';
end;
$$;

revoke all on function public.record_manual_player_operation(uuid, uuid, uuid, uuid, text, bigint)
  from public, anon, authenticated;
grant execute on function public.record_manual_player_operation(uuid, uuid, uuid, uuid, text, bigint)
  to service_role;
