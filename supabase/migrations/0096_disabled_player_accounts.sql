-- A house admin can disable a player's account: "deleting" it without deleting
-- anything. The player can no longer sign in, play, deposit, withdraw or write
-- to support, and the account leaves the default player list. Every record
-- (identity, ledger, requests, messages) stays, and the admin can enable the
-- account again. The CI stays taken, so the same person cannot sign up twice.

alter table public.player_restrictions
  add column disabled_at timestamptz,
  add column disabled_by uuid references public.profiles(id) on delete set null,
  add column disabled_reason text not null default '' check (length(disabled_reason) <= 300);

create function public.set_player_disabled(target_casino uuid, target_player uuid, disable boolean, reason text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  cleaned text := left(trim(regexp_replace(coalesce(reason, ''), '\s+', ' ', 'g')), 300);
  was_disabled boolean;
begin
  if disable is null or not public.can_manage_house(target_casino)
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active') then return false; end if;
  -- Serialized with the player's operations, as the other restrictions are.
  perform 1 from public.profiles p
  where p.id = target_player and p.casino_id = target_casino and p.role = 'player'
  for no key update;
  if not found then return false; end if;
  was_disabled := exists (select 1 from public.player_restrictions
    where player_id = target_player and casino_id = target_casino and disabled_at is not null);

  insert into public.player_restrictions as r (player_id, casino_id, disabled_at, disabled_by, disabled_reason, updated_by)
  values (target_player, target_casino, case when disable then now() end, case when disable then auth.uid() end,
    case when disable then cleaned else '' end, auth.uid())
  on conflict (player_id) do update set
    disabled_at = case when disable then coalesce(r.disabled_at, now()) end,
    disabled_by = case when disable then coalesce(r.disabled_by, auth.uid()) end,
    disabled_reason = case when disable then cleaned else '' end,
    updated_by = auth.uid(), updated_at = now()
  where r.casino_id = target_casino;
  if not found then return false; end if;

  -- The panel log (0047) does not watch these columns, so write the entry here.
  if disable is distinct from was_disabled then
    perform public.write_house_panel_activity(target_casino, auth.uid(), 'players', 'restriction_changed', target_player,
      null, case when disable then concat_ws(' · ', 'Cuenta deshabilitada', nullif('Motivo: ' || cleaned, 'Motivo: ')) else 'Cuenta habilitada de nuevo' end);
  end if;
  return true;
end;
$$;
revoke all on function public.set_player_disabled(uuid, uuid, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.set_player_disabled(uuid, uuid, boolean, text) to authenticated;

-- From 0030, plus the disabled account.
create or replace function public.enforce_player_restrictions()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  settings public.player_restrictions;
begin
  if tg_argv[0] = 'message' then
    if new.author_side <> 'player' then return new; end if;
  end if;

  -- Serialize a new operation with changes to the player's restrictions.
  perform 1 from public.profiles p where p.id = new.player_id and p.casino_id = new.casino_id for no key update;
  select * into settings from public.player_restrictions r
  where r.player_id = new.player_id and r.casino_id = new.casino_id;

  if settings.disabled_at is not null then
    raise sqlstate 'PT423' using message = 'La cuenta está deshabilitada';
  elsif settings.permanently_blocked then
    raise sqlstate 'PT423' using message = 'La cuenta está bloqueada';
  elsif tg_argv[0] = 'deposit' and settings.deposit_blocked then
    raise sqlstate 'PT423' using message = 'Las cargas están bloqueadas';
  elsif tg_argv[0] = 'withdrawal' and settings.withdrawal_blocked then
    raise sqlstate 'PT423' using message = 'Los retiros están bloqueados';
  end if;
  return new;
end;
$$;

-- The portal check gains a "disabled" column, so the return type changes.
drop function public.read_player_portal_restrictions(uuid, uuid, inet);
create function public.read_player_portal_restrictions(target_casino uuid, target_player uuid, source_ip inet)
returns table (deposit_blocked boolean, withdrawal_blocked boolean, permanently_blocked boolean, ip_blocked boolean, disabled boolean)
language sql stable security definer set search_path = '' as $$
  select coalesce(r.deposit_blocked, false), coalesce(r.withdrawal_blocked, false), coalesce(r.permanently_blocked, false),
    exists (select 1 from public.player_restrictions b where b.casino_id = target_casino and b.blocked_ip = source_ip),
    r.disabled_at is not null
  from (select 1) as scope
  left join public.player_restrictions r on r.casino_id = target_casino and r.player_id = target_player;
$$;
revoke all on function public.read_player_portal_restrictions(uuid, uuid, inet) from public, anon, authenticated, service_role;
grant execute on function public.read_player_portal_restrictions(uuid, uuid, inet) to service_role;

drop function public.read_house_player_restrictions(uuid, uuid);
create function public.read_house_player_restrictions(target_casino uuid, target_player uuid)
returns table (
  deposit_blocked boolean, withdrawal_blocked boolean, permanently_blocked boolean, ip_blocked boolean, has_ip boolean,
  disabled_at timestamptz, disabled_reason text, disabled_by_name text
)
language sql stable security definer set search_path = '' as $$
  select coalesce(r.deposit_blocked, false), coalesce(r.withdrawal_blocked, false),
    coalesce(r.permanently_blocked, false), r.blocked_ip is not null, r.last_ip is not null,
    r.disabled_at, coalesce(r.disabled_reason, ''), d.display_name
  from public.profiles p
  left join public.player_restrictions r on r.player_id = p.id and r.casino_id = p.casino_id
  left join public.profiles d on d.id = r.disabled_by
  where p.id = target_player and p.casino_id = target_casino and p.role = 'player'
    and public.can_operate_house(target_casino);
$$;
revoke all on function public.read_house_player_restrictions(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_house_player_restrictions(uuid, uuid) to authenticated;

-- From 0088, plus disabled_at so the list can hide disabled accounts.
drop function public.house_player_directory(uuid);
create function public.house_player_directory(target_casino uuid)
returns table (
  id uuid, display_name text, identity_number text, identity_details jsonb,
  verification_decision text, verification_reason text, verification_submitted_at timestamptz,
  created_at timestamptz, verified_at timestamptz, last_sign_in_at timestamptz,
  balance_cents bigint, withdrawable_cents bigint, disabled_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name, p.identity_number, p.identity_details,
    p.verification_decision, p.verification_reason, p.verification_submitted_at,
    p.created_at, p.verified_at, u.last_sign_in_at,
    public.wallet_total_cents(w.real_cents, w.welcome_cents, g.status, g.expires_at),
    coalesce(w.withdrawable_cents, 0), r.disabled_at
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.player_wallets w on w.casino_id = p.casino_id and w.player_id = p.id
  left join public.welcome_bonus_grants g on g.casino_id = p.casino_id and g.player_id = p.id
  left join public.player_restrictions r on r.casino_id = p.casino_id and r.player_id = p.id
  where (select public.can_operate_house(target_casino)) and p.casino_id = target_casino and p.role = 'player'
  order by p.created_at desc, p.id desc;
$$;
revoke all on function public.house_player_directory(uuid) from public, anon, authenticated, service_role;
grant execute on function public.house_player_directory(uuid) to authenticated;

-- From 0092: a disabled player cannot refer or be paid for referring.
create or replace function public.referral_player_active(target_casino uuid, target_player uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    join public.casinos c on c.id = p.casino_id and c.status = 'active'
    left join public.player_restrictions r on r.player_id = p.id
    where p.id = target_player and p.casino_id = target_casino and p.role = 'player' and p.verified_at is not null
      and not coalesce(r.permanently_blocked, false) and r.disabled_at is null
  );
$$;

-- From 0094, plus disabled and enabled accounts.
create or replace function public.telegram_restriction_event()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  blocked text[] := array[]::text[];
  stamp text := extract(epoch from clock_timestamp())::bigint::text;
begin
  if new.permanently_blocked and (tg_op = 'INSERT' or not old.permanently_blocked) then blocked := blocked || 'cuenta'::text; end if;
  if new.deposit_blocked and (tg_op = 'INSERT' or not old.deposit_blocked) then blocked := blocked || 'cargas'::text; end if;
  if new.withdrawal_blocked and (tg_op = 'INSERT' or not old.withdrawal_blocked) then blocked := blocked || 'retiros'::text; end if;
  if cardinality(blocked) > 0 then
    perform public.queue_telegram(new.casino_id, 'alerts', 'player_blocked', new.player_id,
      'alert:blocked:' || new.player_id || ':' || stamp, jsonb_build_object('blocked', blocked, 'actor', new.updated_by));
  end if;
  if new.blocked_ip is not null and (tg_op = 'INSERT' or old.blocked_ip is distinct from new.blocked_ip) then
    perform public.queue_telegram(new.casino_id, 'alerts', 'ip_blocked', new.player_id,
      'alert:ip:' || new.player_id || ':' || stamp, jsonb_build_object('ip', host(new.blocked_ip), 'actor', new.updated_by));
  end if;
  if (new.disabled_at is null) is distinct from (case when tg_op = 'INSERT' then true else old.disabled_at is null end) then
    perform public.queue_telegram(new.casino_id, 'alerts', case when new.disabled_at is null then 'player_enabled' else 'player_disabled' end,
      new.player_id, 'alert:' || case when new.disabled_at is null then 'enabled' else 'disabled' end || ':' || new.player_id || ':' || stamp,
      jsonb_build_object('actor', new.updated_by, 'reason', new.disabled_reason));
  end if;
  return null;
end;
$$;
