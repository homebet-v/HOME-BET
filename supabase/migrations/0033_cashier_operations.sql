-- Cashier profiles provide an actor ID for the existing operational audit and ledger.
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('superadmin', 'casino_admin', 'player', 'cashier'));
alter table public.profiles drop constraint profiles_role_casino_chk;
alter table public.profiles add constraint profiles_role_casino_chk check (
  (role = 'superadmin' and casino_id is null)
  or (role in ('casino_admin', 'player', 'cashier') and casino_id is not null)
);

create function public.sync_cashier_actor()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.auth_user_id is null then return new; end if;
  insert into public.profiles (id, casino_id, role, display_name)
    values (new.auth_user_id, new.casino_id, 'cashier', new.name)
    on conflict (id) do nothing;
  if not exists (
    select 1 from public.profiles
    where id = new.auth_user_id and casino_id = new.casino_id and role = 'cashier'
  ) then raise exception 'Cashier account has a conflicting profile'; end if;
  return new;
end;
$$;
revoke all on function public.sync_cashier_actor() from public, anon, authenticated;

create trigger sync_cashier_actor
after insert or update of auth_user_id on public.cashier_plans
for each row execute function public.sync_cashier_actor();

insert into public.profiles (id, casino_id, role, display_name)
select auth_user_id, casino_id, 'cashier', name from public.cashier_plans
where auth_user_id is not null on conflict (id) do nothing;

create function public.active_internal_cashier(target_casino uuid, actor_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.cashier_plans p
    join public.casinos c on c.id = p.casino_id and c.status = 'active'
    join public.profiles a on a.id = p.auth_user_id and a.casino_id = p.casino_id and a.role = 'cashier'
    where p.auth_user_id = actor_id and p.casino_id = target_casino
      and p.mode = 'internal' and p.suspended_at is null
  );
$$;
revoke all on function public.active_internal_cashier(uuid, uuid) from public, anon, authenticated;
grant execute on function public.active_internal_cashier(uuid, uuid) to service_role;

create function public.cashier_can_operate(target_casino uuid)
returns boolean language sql volatile security definer set search_path = '' as $$
  select public.active_internal_cashier(target_casino, auth.uid())
    and exists (select 1 from public.cashier_access(target_casino) where mode = 'internal');
$$;
revoke all on function public.cashier_can_operate(uuid) from public, anon;
grant execute on function public.cashier_can_operate(uuid) to authenticated;

create function public.can_operate_house(target_casino uuid)
returns boolean language sql volatile security invoker set search_path = '' as $$
  select public.can_manage_house(target_casino) or public.cashier_can_operate(target_casino);
$$;
revoke all on function public.can_operate_house(uuid) from public, anon;
grant execute on function public.can_operate_house(uuid) to authenticated;

-- Additional read policies keep the administrator and player policies intact.
create policy cashier_players_read on public.profiles for select to authenticated
  using (role = 'player' and public.cashier_can_operate(casino_id));
create policy cashier_ledger_read on public.ledger_entries for select to authenticated
  using (public.cashier_can_operate(casino_id));
create policy cashier_rounds_read on public.game_rounds for select to authenticated
  using (public.cashier_can_operate(casino_id));
create policy cashier_deposits_read on public.deposit_requests for select to authenticated
  using (public.cashier_can_operate(casino_id));
create policy cashier_withdrawals_read on public.withdrawal_requests for select to authenticated
  using (public.cashier_can_operate(casino_id));
create policy cashier_house_chips_read on public.house_chip_entries for select to authenticated
  using (public.cashier_can_operate(casino_id));
create policy cashier_deposit_accounts_read on public.house_deposit_accounts for select to authenticated
  using (public.cashier_can_operate(casino_id));
create policy cashier_player_notes_read on public.player_admin_notes for select to authenticated
  using (public.cashier_can_operate(casino_id));
create policy cashier_message_threads_read on public.house_message_threads for select to authenticated
  using (public.cashier_can_operate(casino_id));
create policy cashier_messages_read on public.house_messages for select to authenticated
  using (public.cashier_can_operate(casino_id));
alter policy bonus_read on public.deposit_bonuses using (
  public.can_manage_house(casino_id)
  or (public.current_role() = 'player' and casino_id = public.current_casino_id()
    and now() >= starts_at and now() < ends_at)
);
create policy cashier_message_broadcast_read on realtime.messages for select to authenticated
  using (extension = 'broadcast' and exists (
    select 1 from public.casinos c
    where (select realtime.topic()) = 'house-chat:admin:' || c.id::text
      and public.cashier_can_operate(c.id)
  ));

create index cashier_daily_credits on public.house_chip_entries (casino_id, actor_id, created_at)
  where amount_cents < 0;

create function public.cashier_credits_today(target_casino uuid)
returns bigint language sql stable security invoker set search_path = '' as $$
  select coalesce(-sum(e.amount_cents), 0)::bigint
  from public.house_chip_entries e
  where e.casino_id = target_casino and e.actor_id = auth.uid() and e.amount_cents < 0
    and e.created_at >= date_trunc('day', now() at time zone 'America/Asuncion') at time zone 'America/Asuncion'
  having public.cashier_can_operate(target_casino);
$$;
revoke all on function public.cashier_credits_today(uuid) from public, anon;
grant execute on function public.cashier_credits_today(uuid) to authenticated;

-- Existing operation RPCs keep their signatures and behavior.

create or replace function public.update_house_player_details(target_casino uuid, target_player uuid, details jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_operate_house(target_casino) or jsonb_typeof(details) is distinct from 'object'
    or length(details::text) > 1600 or length(trim(coalesce(details ->> 'firstName', ''))) not between 1 and 254
    or length(trim(coalesce(details ->> 'lastName', ''))) not between 1 and 254
  then return false; end if;
  update public.profiles set identity_details = details,
    display_name = trim(concat_ws(' ', details ->> 'firstName', details ->> 'lastName'))
  where id = target_player and casino_id = target_casino and role = 'player';
  return found;
end;
$$;

create or replace function public.read_player_wallet(target_casino uuid, target_player uuid)
returns table (total_cents bigint, withdrawable_cents bigint)
language plpgsql stable security invoker set search_path = '' as $$
declare
  entry record;
begin
  if current_user <> 'service_role' then
    if not (public.can_operate_house(target_casino) or coalesce(
      target_player = auth.uid() and target_casino = public.current_casino_id(), false
    )) then return; end if;
  end if;

  total_cents := 0;
  withdrawable_cents := 0;
  for entry in
    select kind, amount_cents
    from public.ledger_entries
    where casino_id = target_casino and player_id = target_player
    order by created_at, ledger_position
  loop
    total_cents := total_cents + entry.amount_cents;
    if (entry.kind = 'win' and entry.amount_cents > 0) or entry.kind = 'withdrawal' then
      withdrawable_cents := withdrawable_cents + entry.amount_cents;
    end if;
    withdrawable_cents := greatest(0, least(total_cents, withdrawable_cents));
  end loop;
  return next;
end;
$$;

create or replace function public.house_player_directory(target_casino uuid)
returns table (
  id uuid, display_name text, identity_number text, identity_details jsonb,
  verification_decision text, verification_reason text, verification_submitted_at timestamptz,
  created_at timestamptz, verified_at timestamptz, last_sign_in_at timestamptz,
  balance_cents bigint, withdrawable_cents bigint
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name, p.identity_number, p.identity_details,
    p.verification_decision, p.verification_reason, p.verification_submitted_at,
    p.created_at, p.verified_at, u.last_sign_in_at, w.total_cents, w.withdrawable_cents
  from public.profiles p
  join auth.users u on u.id = p.id
  cross join lateral public.read_player_wallet(p.casino_id, p.id) w
  where public.can_operate_house(target_casino) and p.casino_id = target_casino and p.role = 'player'
  order by p.created_at desc, p.id desc;
$$;

create or replace function public.send_house_message(target_casino uuid, target_player uuid, message_id uuid, message_body text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  sender uuid := auth.uid();
  side text;
  message_time timestamptz;
begin
  if sender is null or message_id is null or message_body is null
    or char_length(btrim(message_body)) not between 1 and 2000
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active')
  then return false; end if;

  if public.can_operate_house(target_casino) then
    side := 'house';
  elsif sender = target_player and public.current_role() = 'player' and public.current_casino_id() = target_casino then
    side := 'player';
    insert into public.house_message_threads(casino_id, player_id)
      values (target_casino, target_player) on conflict do nothing;
  else return false;
  end if;

  perform 1 from public.house_message_threads
    where casino_id = target_casino and player_id = target_player for update;
  if not found then return false; end if;

  insert into public.house_messages(id, casino_id, player_id, author_id, author_side, body, created_at)
    values (message_id, target_casino, target_player, sender, side, btrim(message_body), clock_timestamp())
    on conflict (id) do nothing returning created_at into message_time;
  if not found then
    return exists (select 1 from public.house_messages
      where id = message_id and casino_id = target_casino and player_id = target_player
        and author_id = sender and body = btrim(message_body));
  end if;

  update public.house_message_threads set status = 'open', last_message_at = greatest(last_message_at, message_time)
    where casino_id = target_casino and player_id = target_player;
  return true;
end;
$$;

create or replace function public.set_house_message_status(target_casino uuid, target_player uuid, next_status text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public.can_operate_house(target_casino), false) or next_status is null
    or next_status not in ('open', 'resolved')
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active')
  then return false; end if;

  update public.house_message_threads set status = next_status
    where casino_id = target_casino and player_id = target_player;
  return found;
end;
$$;

create or replace function public.house_message_inbox_totals(target_casino uuid)
returns table (pending bigint, attending bigint, resolved_today bigint)
language sql stable security invoker set search_path = '' as $$
  select
    count(*) filter (where status = 'open' and last_author_side = 'player'),
    count(*) filter (where status = 'open' and last_author_side = 'house'),
    count(*) filter (where status = 'resolved' and resolved_at >= day_start and resolved_at < day_end)
  from public.house_message_threads
  cross join lateral (
    select
      date_trunc('day', now() at time zone 'America/Asuncion') at time zone 'America/Asuncion' as day_start,
      (date_trunc('day', now() at time zone 'America/Asuncion') + interval '1 day') at time zone 'America/Asuncion' as day_end
  ) as today
  where casino_id = target_casino and public.can_operate_house(target_casino);
$$;

create or replace function public.send_house_message_with_image(target_casino uuid, target_player uuid, message_id uuid, message_body text, attachment_path text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  sender uuid := auth.uid();
  side text;
  message_time timestamptz;
begin
  if sender is null or message_id is null or message_body is null
    or char_length(btrim(message_body)) > 2000
    or (btrim(message_body) = '' and attachment_path is null)
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active')
  then return false; end if;

  if attachment_path is not null and (
    attachment_path !~ ('^' || target_casino::text || '/' || target_player::text || '/messages/' || message_id::text || '-[0-9a-f]{64}[.]jpg$')
    or not exists (select 1 from storage.objects where bucket_id = 'house-documents' and name = attachment_path)
  ) then return false; end if;

  if public.can_operate_house(target_casino) then
    side := 'house';
  elsif sender = target_player and public.current_role() = 'player' and public.current_casino_id() = target_casino then
    side := 'player';
    insert into public.house_message_threads(casino_id, player_id)
      values (target_casino, target_player) on conflict do nothing;
  else return false;
  end if;

  perform 1 from public.house_message_threads
    where casino_id = target_casino and player_id = target_player for update;
  if not found then return false; end if;

  insert into public.house_messages(id, casino_id, player_id, author_id, author_side, body, image_path, created_at)
    values (message_id, target_casino, target_player, sender, side, btrim(message_body), attachment_path, clock_timestamp())
    on conflict (id) do nothing returning created_at into message_time;
  if not found then
    return exists (select 1 from public.house_messages
      where id = message_id and casino_id = target_casino and player_id = target_player
        and author_id = sender and body = btrim(message_body) and image_path is not distinct from attachment_path);
  end if;

  update public.house_message_threads set status = 'open', last_message_at = greatest(last_message_at, message_time)
    where casino_id = target_casino and player_id = target_player;
  return true;
end;
$$;

create or replace function public.edit_house_message(
  target_casino uuid,
  target_message uuid,
  message_body text,
  expected_edited_at timestamptz
)
returns text language plpgsql security definer set search_path = '' as $$
declare
  current_body text;
  current_edit timestamptz;
  attachment text;
  clean_body text := btrim(message_body);
begin
  if auth.uid() is null
    or not public.can_operate_house(target_casino)
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active')
    or clean_body is null or char_length(clean_body) > 2000
  then return 'denied'; end if;

  select body, edited_at, image_path
    into current_body, current_edit, attachment
    from public.house_messages
    where id = target_message and casino_id = target_casino
      and author_id = auth.uid() and author_side = 'house'
    for update;

  if not found or (clean_body = '' and attachment is null) then return 'denied'; end if;
  if clean_body = current_body then return 'saved'; end if;
  if current_edit is distinct from expected_edited_at then return 'conflict'; end if;

  update public.house_messages set body = clean_body, edited_at = clock_timestamp()
    where id = target_message and casino_id = target_casino;
  return 'saved';
end;
$$;

create or replace function public.house_chip_balance(target_casino uuid)
returns bigint language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(l.amount_cents), 0)::bigint
  from public.house_chip_entries l where l.casino_id = target_casino
  having public.can_operate_house(target_casino);
$$;

create or replace function public.house_player_movements(target_casino uuid, target_player uuid)
returns table (
  id uuid, created_at timestamptz, kind text, game_name text, round_type text, roulette_spot text,
  balance_before_cents text, stake_cents text, balance_after_stake_cents text,
  prize_cents text, net_cents text, balance_after_cents text
)
language sql stable security definer set search_path = '' as $$
  -- Scope all rows before reading catalog names, including retired games.
  with authorized as materialized (
    select p.id
    from public.profiles p
    where public.can_operate_house(target_casino)
      and p.casino_id = target_casino and p.id = target_player and p.role = 'player'
  ), recent_rounds as materialized (
    select r.*
    from public.game_rounds r join authorized a on a.id = r.player_id
    where r.casino_id = target_casino and r.status = 'settled'
    order by r.created_at desc, r.id desc
    limit 50
  ), ledger as materialized (
    select l.id, l.kind, l.amount_cents, l.deposit_id, l.game_round_id, l.created_at, l.ledger_position,
      sum(l.amount_cents) over (order by l.created_at, l.ledger_position rows unbounded preceding) as balance_after
    from public.ledger_entries l join authorized a on a.id = l.player_id
    where l.casino_id = target_casino
  ), round_ledger as (
    select l.game_round_id,
      (array_agg(l.balance_after - l.amount_cents order by l.created_at, l.ledger_position))[1] as balance_before,
      (array_agg(l.balance_after order by l.created_at desc, l.ledger_position desc))[1] as balance_after,
      min(l.ledger_position) as ledger_position,
      coalesce(-sum(l.amount_cents) filter (where l.kind = 'stake'), 0) as stake,
      coalesce(sum(l.amount_cents) filter (where l.kind = 'win'), 0) as prize
    from ledger l join recent_rounds r on r.id = l.game_round_id
    where l.kind in ('stake', 'win')
    group by l.game_round_id
  ), round_info as (
    select r.id, r.created_at, g.name, l.ledger_position, l.balance_before, l.balance_after,
      case when r.detail->>'balanceCents' ~ '^-?[0-9]+$' then (r.detail->>'balanceCents')::numeric end as snapshot,
      r.bet_cents, r.payout_cents, l.stake, l.prize,
      case
        when r.detail #>> '{lastRound,number}' is not null then 'roulette'
        when r.detail #>> '{lastRound,isFree}' = 'true' then 'free-spin'
        when r.detail #>> '{lastRound,kind}' = 'bonus' and r.bet_cents = 0 then 'bonus-payout'
        when r.detail #>> '{lastRound,kind}' = 'bonus' then 'opens-bonus'
        when r.detail #>> '{lastRound,kind}' = 'free-spins' then 'opens-free-spins'
        when r.detail #>> '{lastRound,isFree}' = 'false' then 'slot'
      end as round_type,
      case when jsonb_typeof(r.detail #> '{lastRound,bets}') = 'array' then
        case jsonb_array_length(r.detail #> '{lastRound,bets}')
          when 0 then null
          when 1 then r.detail #>> '{lastRound,bets,0,spotId}'
          else 'multiple'
        end
      end as roulette_spot
    from recent_rounds r
    join public.games g on g.id = r.game_id
    left join round_ledger l on l.game_round_id = r.id
  ), settled_rounds as (
    select r.id, r.created_at, r.name, r.ledger_position, r.round_type, r.roulette_spot,
      coalesce(r.snapshot + r.bet_cents - r.payout_cents, r.balance_before) as balance_before,
      case when r.snapshot is not null then r.bet_cents else r.stake end as stake,
      case when r.snapshot is not null then r.payout_cents else r.prize end as prize,
      coalesce(r.snapshot, r.balance_after) as balance_after
    from round_info r
  ), movements as (
    select r.id, r.created_at, r.ledger_position, 'round'::text as kind, r.name, r.round_type, r.roulette_spot,
      r.balance_before, r.stake, r.balance_before - r.stake as balance_after_stake,
      r.prize, r.prize - r.stake as net, r.balance_after
    from settled_rounds r

    union all

    select l.id, l.created_at, l.ledger_position,
      case when l.kind = 'adjustment' and l.deposit_id is not null then 'deposit' else l.kind end,
      null, null, null, l.balance_after - l.amount_cents,
      case when l.kind = 'stake' then -l.amount_cents end,
      case when l.kind = 'stake' then l.balance_after end,
      case when l.kind = 'win' then l.amount_cents end,
      l.amount_cents, l.balance_after
    from ledger l
    where not exists (
      select 1 from public.game_rounds r
      where l.kind in ('stake', 'win') and r.id = l.game_round_id
        and r.casino_id = target_casino and r.player_id = target_player and r.status = 'settled'
    )
  )
  select m.id, m.created_at, m.kind, m.name, m.round_type, m.roulette_spot,
    m.balance_before::text, m.stake::text, m.balance_after_stake::text, m.prize::text, m.net::text, m.balance_after::text
  from movements m
  order by m.created_at desc, m.ledger_position desc nulls last, m.id desc
  limit 50;
$$;

create or replace function public.save_player_admin_note(target_casino uuid, target_player uuid, note_text text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_operate_house(target_casino) or char_length(coalesce(note_text, '')) > 1000
    or not exists (
      select 1 from public.profiles p join public.casinos c on c.id = p.casino_id
      where p.id = target_player and p.role = 'player' and p.casino_id = target_casino and c.status = 'active'
    )
  then return false; end if;

  insert into public.player_admin_notes (player_id, casino_id, note, updated_by)
  values (target_player, target_casino, trim(coalesce(note_text, '')), auth.uid())
  on conflict (player_id) do update
  set note = excluded.note, updated_by = excluded.updated_by, updated_at = now()
  where player_admin_notes.casino_id = target_casino;
  return found;
end;
$$;

create or replace function public.review_house_player(target_casino uuid, target_player uuid, decision text, reason text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  photo_folder text := target_casino::text || '/' || target_player::text || '/identity/';
begin
  if not public.can_operate_house(target_casino) or decision is null or decision not in ('verified', 'denied', 'rejected')
    or length(coalesce(reason, '')) > 1000
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active')
  then return false; end if;

  update public.profiles set
    verified_at = case when decision = 'verified' then coalesce(verified_at, now()) end,
    verified_by = case when decision = 'verified' then auth.uid() end,
    verification_decision = case when decision = 'verified' then 'pending' else decision end,
    verification_reason = trim(coalesce(reason, ''))
  where id = target_player and casino_id = target_casino and role = 'player'
    and (decision <> 'verified' or verified_at is not null or (
      verification_submitted_at is not null
      and starts_with(identity_files ->> 'front', photo_folder)
      and starts_with(identity_files ->> 'back', photo_folder)
      and starts_with(identity_files ->> 'selfie', photo_folder)
    ));
  return found;
end;
$$;

create or replace function public.read_house_player_restrictions(target_casino uuid, target_player uuid)
returns table (deposit_blocked boolean, withdrawal_blocked boolean, permanently_blocked boolean, ip_blocked boolean, has_ip boolean)
language sql stable security definer set search_path = '' as $$
  select coalesce(r.deposit_blocked, false), coalesce(r.withdrawal_blocked, false),
    coalesce(r.permanently_blocked, false), r.blocked_ip is not null, r.last_ip is not null
  from public.profiles p
  left join public.player_restrictions r on r.player_id = p.id and r.casino_id = p.casino_id
  where p.id = target_player and p.casino_id = target_casino and p.role = 'player'
    and public.can_operate_house(target_casino);
$$;

create or replace function public.set_house_player_restriction(target_casino uuid, target_player uuid, restriction text, enabled boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_operate_house(target_casino) or enabled is null
    or restriction is null or restriction not in ('deposit', 'withdrawal', 'permanent', 'ip')
  then return false; end if;

  perform 1 from public.profiles p
  where p.id = target_player and p.casino_id = target_casino and p.role = 'player'
  for no key update;
  if not found then return false; end if;

  if restriction = 'ip' and enabled and not exists (
    select 1 from public.player_restrictions r
    where r.player_id = target_player and r.casino_id = target_casino and r.last_ip is not null
  ) then return false; end if;

  insert into public.player_restrictions as r (
    player_id, casino_id, deposit_blocked, withdrawal_blocked, permanently_blocked, updated_by
  )
  values (target_player, target_casino, enabled and restriction = 'deposit',
    enabled and restriction = 'withdrawal', enabled and restriction = 'permanent', auth.uid())
  on conflict (player_id) do update set
    deposit_blocked = case when restriction = 'deposit' then enabled else r.deposit_blocked end,
    withdrawal_blocked = case when restriction = 'withdrawal' then enabled else r.withdrawal_blocked end,
    permanently_blocked = case when restriction = 'permanent' then enabled else r.permanently_blocked end,
    blocked_ip = case when restriction <> 'ip' then r.blocked_ip
      when enabled then coalesce(r.blocked_ip, r.last_ip) end,
    updated_by = auth.uid(), updated_at = now()
  where r.casino_id = target_casino;

  return found;
end;
$$;

create or replace function public.credit_player_chips(
  target_casino uuid, target_player uuid, actor_id uuid, cents bigint, request_ref uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if cents is null or cents <= 0 or cents > 100000000 or request_ref is null then
    raise exception 'Invalid amount or reference';
  end if;
  if not (exists (
    select 1 from public.profiles a
    join public.casinos c on c.id = target_casino and c.status = 'active'
    where a.id = actor_id and (
      a.role = 'superadmin' or (a.role = 'casino_admin' and a.casino_id = c.id)
    )
  ) or public.active_internal_cashier(target_casino, actor_id)) or not exists (
    select 1 from public.profiles
    where id = target_player and casino_id = target_casino and role = 'player'
  ) then
    raise exception 'Operation not authorized';
  end if;

  insert into public.ledger_entries (
    casino_id, player_id, amount_cents, kind, adjustment_ref, adjustment_actor
  ) values (target_casino, target_player, cents, 'adjustment', request_ref, actor_id)
  on conflict (adjustment_ref) do nothing;

  if not exists (
    select 1 from public.ledger_entries where adjustment_ref = request_ref
    and casino_id = target_casino and player_id = target_player
    and adjustment_actor = actor_id and amount_cents = cents
  ) then
    raise exception 'Conflicting adjustment reference';
  end if;
end;
$$;

create or replace function public.review_player_deposit(target_casino uuid, target_id uuid, actor_id uuid, decision text, explanation text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  request public.deposit_requests;
begin
  if decision is null or not (exists (
    select 1 from public.profiles p join public.casinos c on c.id = target_casino and c.status = 'active'
    where p.id = actor_id and (p.role = 'superadmin' or (p.role = 'casino_admin' and p.casino_id = c.id))
  ) or public.active_internal_cashier(target_casino, actor_id)) then return false; end if;

  select * into request from public.deposit_requests
  where id = target_id and casino_id = target_casino for update;
  if not found then return false; end if;
  if request.status in ('accepted','rejected') then
    return request.status = decision and request.claimed_by = actor_id;
  end if;
  if request.status = 'reviewing' and request.claimed_by <> actor_id then return false; end if;
  if decision = 'reviewing' then
    update public.deposit_requests set status = 'reviewing', claimed_by = actor_id where id = target_id;
    return true;
  end if;
  if decision = 'accepted' then
    insert into public.ledger_entries (casino_id, player_id, kind, amount_cents, adjustment_actor, deposit_id)
    values (target_casino, request.player_id, 'adjustment', request.requested_cents + request.bonus_cents, actor_id, target_id);
  elsif decision <> 'rejected' or length(trim(coalesce(explanation, ''))) not between 1 and 1000 then
    return false;
  end if;

  update public.deposit_requests
  set status = decision, claimed_by = actor_id, reviewed_at = now(),
    reason = case when decision = 'rejected' then trim(explanation) else '' end
  where id = target_id;
  return true;
end;
$$;

create or replace function public.review_player_withdrawal(target_casino uuid, target_id uuid, actor_id uuid, decision text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  request public.withdrawal_requests;
  entry record;
  total_cents bigint := 0;
  withdrawable_cents bigint := 0;
begin
  if decision is null or decision not in ('pending', 'reviewing', 'accepted', 'rejected') or not (exists (
    select 1 from public.profiles p
    join public.casinos c on c.id = target_casino and c.status = 'active'
    where p.id = actor_id and (p.role = 'superadmin' or (p.role = 'casino_admin' and p.casino_id = c.id))
  ) or public.active_internal_cashier(target_casino, actor_id)) then raise exception 'Operation not authorized'; end if;

  select * into request from public.withdrawal_requests
  where id = target_id and casino_id = target_casino for update;
  if not found then raise exception 'Operation not authorized'; end if;
  if request.status = 'accepted' then
    if decision = 'accepted' then return; end if;
    raise exception 'Withdrawal already paid';
  end if;
  if request.status = 'rejected' then
    if decision = 'rejected' then return; end if;
    raise exception 'Withdrawal already rejected';
  end if;

  if decision = 'rejected' then
    delete from public.ledger_entries
    where adjustment_ref = request.id and casino_id = request.casino_id and player_id = request.player_id
      and kind = 'withdrawal' and amount_cents = -request.requested_cents;
  elsif decision = 'accepted' and not exists (
    select 1 from public.ledger_entries
    where adjustment_ref = request.id and casino_id = request.casino_id and player_id = request.player_id
      and kind = 'withdrawal' and amount_cents = -request.requested_cents
  ) then
    for entry in
      select kind, amount_cents from public.ledger_entries
      where casino_id = request.casino_id and player_id = request.player_id
      order by created_at, ledger_position
    loop
      total_cents := total_cents + entry.amount_cents;
      if (entry.kind = 'win' and entry.amount_cents > 0) or entry.kind = 'withdrawal' then
        withdrawable_cents := withdrawable_cents + entry.amount_cents;
      end if;
      withdrawable_cents := greatest(0, least(total_cents, withdrawable_cents));
    end loop;
    if request.requested_cents > withdrawable_cents then raise exception 'Withdrawal exceeds balance'; end if;
    insert into public.ledger_entries (casino_id, player_id, kind, amount_cents, adjustment_actor, adjustment_ref)
    values (request.casino_id, request.player_id, 'withdrawal', -request.requested_cents, actor_id, request.id);
  end if;

  update public.withdrawal_requests
  set status = decision, claimed_by = actor_id, reviewed_at = now()
  where id = request.id;
end;
$$;
