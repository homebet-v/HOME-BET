-- Referrals ("Recomendados").
--
-- A verified player shares a code. A new player enters it when signing up or
-- while verifying, before their first approved deposit. When the house
-- approves the referred player's first deposit that reaches the minimum, both
-- players receive chips in the same transaction: the referrer a reward and the
-- referred player an extra. Each house sets each part as a fixed amount or a
-- percentage of that deposit. Rewards are adjustments: playable chips, and only
-- prizes become withdrawable.
--
-- A referral keeps the conditions that were in force when the code was entered.

create table public.referral_rules (
  casino_id uuid primary key references public.casinos(id),
  enabled boolean not null default false,
  min_deposit_cents bigint not null check (min_deposit_cents between 1 and 100000000),
  expiry_days integer not null check (expiry_days between 1 and 365),
  monthly_limit integer check (monthly_limit between 1 and 1000),
  referrer_mode text not null,
  referrer_value bigint not null,
  referrer_cap_cents bigint,
  referred_mode text not null,
  referred_value bigint not null,
  referred_cap_cents bigint,
  updated_at timestamptz not null default now(),
  -- fixed: value in cents, 0 turns that part off. percentage: value in basis points (100 = 1%) with a cap.
  constraint referral_rules_referrer_check check (
    (referrer_mode = 'fixed' and referrer_value between 0 and 100000000 and referrer_cap_cents is null)
    or (referrer_mode = 'percentage' and referrer_value between 1 and 10000 and referrer_cap_cents is not null and referrer_cap_cents between 1 and 100000000)),
  constraint referral_rules_referred_check check (
    (referred_mode = 'fixed' and referred_value between 0 and 100000000 and referred_cap_cents is null)
    or (referred_mode = 'percentage' and referred_value between 1 and 10000 and referred_cap_cents is not null and referred_cap_cents between 1 and 100000000))
);
alter table public.referral_rules enable row level security;
revoke all on public.referral_rules from public, anon, authenticated, service_role;
grant select on public.referral_rules to authenticated, service_role;
create policy referral_rules_read on public.referral_rules for select to authenticated
  using ((select public.can_manage_house(casino_id)));

create table public.referral_codes (
  casino_id uuid not null,
  player_id uuid not null,
  -- No I, O, 0 or 1: easy to read aloud and type.
  code text not null check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  created_at timestamptz not null default now(),
  primary key (casino_id, player_id),
  unique (casino_id, code),
  foreign key (player_id, casino_id) references public.profiles(id, casino_id) on delete cascade
);
alter table public.referral_codes enable row level security;
revoke all on public.referral_codes from public, anon, authenticated, service_role;

create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  casino_id uuid not null,
  referred_id uuid not null,
  referrer_id uuid not null,
  status text not null default 'pending' check (status in ('pending', 'qualified', 'paid', 'expired')),
  linked_at timestamptz not null default now(),
  expires_at timestamptz not null,
  min_deposit_cents bigint not null,
  referrer_mode text not null,
  referrer_value bigint not null,
  referrer_cap_cents bigint,
  referred_mode text not null,
  referred_value bigint not null,
  referred_cap_cents bigint,
  deposit_id uuid unique references public.deposit_requests(id),
  deposit_cents bigint,
  referrer_reward_cents bigint not null default 0 check (referrer_reward_cents >= 0),
  referred_reward_cents bigint not null default 0 check (referred_reward_cents >= 0),
  -- ledger_entries.adjustment_ref is unique, so each part can be credited only once.
  referrer_entry_ref uuid not null default gen_random_uuid() unique,
  referred_entry_ref uuid not null default gen_random_uuid() unique,
  qualified_at timestamptz,
  paid_at timestamptz,
  note text not null default '',
  unique (casino_id, referred_id),
  check (referred_id <> referrer_id),
  check ((status in ('qualified', 'paid')) = (deposit_id is not null and deposit_cents is not null and qualified_at is not null)),
  check ((status = 'paid') = (paid_at is not null)),
  foreign key (referred_id, casino_id) references public.profiles(id, casino_id),
  foreign key (referrer_id, casino_id) references public.profiles(id, casino_id)
);
create index referrals_referrer_idx on public.referrals (casino_id, referrer_id, linked_at desc);
create index referrals_house_idx on public.referrals (casino_id, linked_at desc);
create index referrals_open_idx on public.referrals (status, expires_at) where status in ('pending', 'qualified');
alter table public.referrals enable row level security;
revoke all on public.referrals from public, anon, authenticated, service_role;

comment on table public.referrals is
  'One row per referred player. Conditions are copied from referral_rules when the code is entered.';

create function public.referral_reward(reward_mode text, reward_value bigint, reward_cap bigint, deposit bigint)
returns bigint
language sql immutable set search_path = '' as $$
  select case reward_mode
    when 'fixed' then reward_value
    when 'percentage' then least(reward_cap, deposit * reward_value / 10000)
  end;
$$;
revoke all on function public.referral_reward(text, bigint, bigint, bigint) from public, anon, authenticated, service_role;

-- A player who can receive referral chips.
create function public.referral_player_active(target_casino uuid, target_player uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    join public.casinos c on c.id = p.casino_id and c.status = 'active'
    where p.id = target_player and p.casino_id = target_casino and p.role = 'player' and p.verified_at is not null
      and not coalesce((select r.permanently_blocked from public.player_restrictions r where r.player_id = p.id), false)
  );
$$;
revoke all on function public.referral_player_active(uuid, uuid) from public, anon, authenticated, service_role;

create function public.save_referral_rules(
  target_casino uuid, is_enabled boolean, min_deposit bigint, days integer, month_limit integer,
  referrer_kind text, referrer_amount bigint, referrer_cap bigint,
  referred_kind text, referred_amount bigint, referred_cap bigint
)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_house(target_casino)
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active')
    or is_enabled is null then return false; end if;
  insert into public.referral_rules (
    casino_id, enabled, min_deposit_cents, expiry_days, monthly_limit,
    referrer_mode, referrer_value, referrer_cap_cents, referred_mode, referred_value, referred_cap_cents
  ) values (
    target_casino, is_enabled, min_deposit, days, month_limit,
    referrer_kind, referrer_amount, referrer_cap, referred_kind, referred_amount, referred_cap
  )
  on conflict (casino_id) do update set
    enabled = excluded.enabled, min_deposit_cents = excluded.min_deposit_cents, expiry_days = excluded.expiry_days,
    monthly_limit = excluded.monthly_limit, referrer_mode = excluded.referrer_mode, referrer_value = excluded.referrer_value,
    referrer_cap_cents = excluded.referrer_cap_cents, referred_mode = excluded.referred_mode,
    referred_value = excluded.referred_value, referred_cap_cents = excluded.referred_cap_cents, updated_at = now();
  return true;
exception when check_violation or not_null_violation then
  return false;
end;
$$;
revoke all on function public.save_referral_rules(uuid, boolean, bigint, integer, integer, text, bigint, bigint, text, bigint, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.save_referral_rules(uuid, boolean, bigint, integer, integer, text, bigint, bigint, text, bigint, bigint)
  to authenticated;

-- The player's code, created the first time a verified player asks for it.
create function public.ensure_referral_code(target_casino uuid, target_player uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  random_bytes bytea;
  candidate text;
  saved text;
begin
  select code into saved from public.referral_codes where casino_id = target_casino and player_id = target_player;
  if found then return saved; end if;
  if not public.referral_player_active(target_casino, target_player) then return null; end if;
  for attempt in 1..10 loop
    -- The first six bytes of a version 4 UUID are random; 32 symbols keep every byte uniform.
    random_bytes := uuid_send(gen_random_uuid());
    candidate := '';
    for byte_index in 0..5 loop
      candidate := candidate || substr(alphabet, get_byte(random_bytes, byte_index) % 32 + 1, 1);
    end loop;
    insert into public.referral_codes (casino_id, player_id, code) values (target_casino, target_player, candidate)
    on conflict do nothing;
    select code into saved from public.referral_codes where casino_id = target_casino and player_id = target_player;
    if found then return saved; end if;
  end loop;
  raise exception 'No se pudo generar un código de recomendador.';
end;
$$;
revoke all on function public.ensure_referral_code(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.ensure_referral_code(uuid, uuid) to service_role;

create function public.referral_code_owner(target_casino uuid, entered_code text)
returns uuid
language sql stable security definer set search_path = '' as $$
  select c.player_id from public.referral_codes c
  where c.casino_id = target_casino and c.code = upper(regexp_replace(coalesce(entered_code, ''), '[^A-Za-z0-9]', '', 'g'))
    and public.referral_player_active(c.casino_id, c.player_id);
$$;
revoke all on function public.referral_code_owner(uuid, text) from public, anon, authenticated, service_role;

-- Checked before an account is created, so a mistyped code can be fixed first.
create function public.referral_code_status(target_casino uuid, entered_code text)
returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select 1 from public.referral_rules where casino_id = target_casino and enabled) then 'disabled'
    when public.referral_code_owner(target_casino, entered_code) is null then 'invalid'
    else 'valid'
  end;
$$;
revoke all on function public.referral_code_status(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.referral_code_status(uuid, text) to service_role;

create function public.link_referral(target_casino uuid, target_player uuid, entered_code text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  rules public.referral_rules;
  referrer uuid;
begin
  -- One link per player, decided one at a time.
  perform 1 from public.profiles where id = target_player and casino_id = target_casino and role = 'player' for update;
  if not found then return 'denied'; end if;
  if exists (select 1 from public.referrals where casino_id = target_casino and referred_id = target_player) then
    return 'already_linked';
  end if;
  if exists (select 1 from public.deposit_requests where casino_id = target_casino and player_id = target_player and status = 'accepted') then
    return 'closed';
  end if;
  select * into rules from public.referral_rules where casino_id = target_casino and enabled;
  if not found then return 'disabled'; end if;
  referrer := public.referral_code_owner(target_casino, entered_code);
  if referrer is null then return 'invalid'; end if;
  if referrer = target_player then return 'own'; end if;
  if exists (select 1 from public.referrals where casino_id = target_casino and referred_id = referrer and referrer_id = target_player) then
    return 'mutual';
  end if;
  insert into public.referrals (
    casino_id, referred_id, referrer_id, expires_at, min_deposit_cents,
    referrer_mode, referrer_value, referrer_cap_cents, referred_mode, referred_value, referred_cap_cents
  ) values (
    target_casino, target_player, referrer, now() + make_interval(days => rules.expiry_days), rules.min_deposit_cents,
    rules.referrer_mode, rules.referrer_value, rules.referrer_cap_cents,
    rules.referred_mode, rules.referred_value, rules.referred_cap_cents
  );
  return 'linked';
end;
$$;
revoke all on function public.link_referral(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.link_referral(uuid, uuid, text) to service_role;

-- Credits a qualified referral when the house has the chips. Safe to call again.
-- Locks follow the order of every chip movement: player wallets first, then the
-- house treasury (taken by debit_house_chip_account on insert).
create function public.pay_referral(target_referral uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  referral public.referrals;
  limit_per_month integer;
  referrer_reward bigint;
  outcome text := '';
begin
  select * into referral from public.referrals where id = target_referral;
  if not found or referral.status <> 'qualified' then return; end if;
  perform 1 from public.player_wallets
  where casino_id = referral.casino_id and player_id in (referral.referrer_id, referral.referred_id)
  order by player_id for update;
  select * into referral from public.referrals where id = target_referral for update;
  if referral.status <> 'qualified' then return; end if;
  -- Rewards of one referrer are decided one at a time, so the monthly limit holds.
  perform 1 from public.referral_codes where casino_id = referral.casino_id and player_id = referral.referrer_id for update;

  referrer_reward := referral.referrer_reward_cents;
  if referrer_reward > 0 and not public.referral_player_active(referral.casino_id, referral.referrer_id) then
    referrer_reward := 0;
    outcome := 'El recomendador no está habilitado para recibir fichas.';
  end if;
  select monthly_limit into limit_per_month from public.referral_rules where casino_id = referral.casino_id;
  if referrer_reward > 0 and limit_per_month is not null and (
    select count(*) from public.referrals
    where casino_id = referral.casino_id and referrer_id = referral.referrer_id and status = 'paid' and referrer_reward_cents > 0
      and paid_at >= date_trunc('month', now() at time zone 'America/Asuncion') at time zone 'America/Asuncion'
  ) >= limit_per_month then
    referrer_reward := 0;
    outcome := 'El recomendador alcanzó el tope mensual de recomendados.';
  end if;

  begin
    if referrer_reward > 0 then
      insert into public.ledger_entries (casino_id, player_id, kind, amount_cents, adjustment_ref)
      values (referral.casino_id, referral.referrer_id, 'adjustment', referrer_reward, referral.referrer_entry_ref);
    end if;
    if referral.referred_reward_cents > 0 then
      insert into public.ledger_entries (casino_id, player_id, kind, amount_cents, adjustment_ref)
      values (referral.casino_id, referral.referred_id, 'adjustment', referral.referred_reward_cents, referral.referred_entry_ref);
    end if;
  exception when sqlstate 'PT422' then
    update public.referrals set note = 'Esperando fichas de la casa.' where id = referral.id;
    return;
  end;
  update public.referrals
  set status = 'paid', paid_at = now(), referrer_reward_cents = referrer_reward, note = outcome
  where id = referral.id;
end;
$$;
revoke all on function public.pay_referral(uuid) from public, anon, authenticated, service_role;

-- Runs when the house approves a deposit, whoever approves it.
create function public.qualify_referral_deposit()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  referral public.referrals;
begin
  select * into referral from public.referrals
  where casino_id = new.casino_id and referred_id = new.player_id and status = 'pending' for update;
  if not found then return null; end if;
  if referral.expires_at <= now() then
    update public.referrals set status = 'expired', note = 'Venció antes de una carga que alcance el mínimo.' where id = referral.id;
    return null;
  end if;
  if new.requested_cents < referral.min_deposit_cents then return null; end if;

  update public.referrals set
    status = 'qualified', deposit_id = new.id, deposit_cents = new.requested_cents, qualified_at = now(),
    referrer_reward_cents = public.referral_reward(referral.referrer_mode, referral.referrer_value, referral.referrer_cap_cents, new.requested_cents),
    referred_reward_cents = public.referral_reward(referral.referred_mode, referral.referred_value, referral.referred_cap_cents, new.requested_cents)
  where id = referral.id;
  -- This transaction already holds the treasury, so it must not wait for the
  -- referrer's wallet. Pay now if that wallet is free; otherwise sweep_referrals
  -- pays within a minute. The deposit is approved either way.
  begin
    perform 1 from public.player_wallets
    where casino_id = new.casino_id and player_id = referral.referrer_id for update nowait;
    if found then perform public.pay_referral(referral.id); end if;
  exception when others then
    raise warning 'Referral % waits for the sweep: %', referral.id, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.qualify_referral_deposit() from public, anon, authenticated, service_role;
create trigger qualify_referral_deposit after update of status on public.deposit_requests
  for each row when (new.status = 'accepted' and old.status is distinct from 'accepted')
  execute function public.qualify_referral_deposit();

create function public.sweep_referrals()
returns void
language plpgsql security definer set search_path = '' as $$
declare
  waiting record;
begin
  update public.referrals set status = 'expired', note = 'Venció antes de una carga que alcance el mínimo.'
  where status = 'pending' and expires_at <= now();
  for waiting in select id from public.referrals where status = 'qualified' order by qualified_at limit 100 loop
    begin
      perform public.pay_referral(waiting.id);
    exception when others then
      raise warning 'Referral % is waiting: %', waiting.id, sqlerrm;
    end;
  end loop;
end;
$$;
revoke all on function public.sweep_referrals() from public, anon, authenticated, service_role;
grant execute on function public.sweep_referrals() to service_role;
select cron.schedule('homebet-referral-sweep', '* * * * *', 'select public.sweep_referrals()');

-- What the player sees in "Recomendados". Names are masked by the app.
create function public.player_referral_overview(target_casino uuid, target_player uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  rules public.referral_rules;
  own public.referrals;
  linked boolean;
  deposited boolean;
begin
  if not exists (select 1 from public.profiles where id = target_player and casino_id = target_casino and role = 'player') then
    return null;
  end if;
  select * into rules from public.referral_rules where casino_id = target_casino;
  select * into own from public.referrals where casino_id = target_casino and referred_id = target_player;
  linked := found;
  deposited := exists (select 1 from public.deposit_requests where casino_id = target_casino and player_id = target_player and status = 'accepted');
  return jsonb_build_object(
    'enabled', coalesce(rules.enabled, false),
    'rules', case when rules.enabled then jsonb_build_object(
      'min_deposit_cents', rules.min_deposit_cents, 'expiry_days', rules.expiry_days,
      'referrer_mode', rules.referrer_mode, 'referrer_value', rules.referrer_value, 'referrer_cap_cents', rules.referrer_cap_cents,
      'referred_mode', rules.referred_mode, 'referred_value', rules.referred_value, 'referred_cap_cents', rules.referred_cap_cents
    ) end,
    'code', case when rules.enabled then public.ensure_referral_code(target_casino, target_player) end,
    'can_enter_code', coalesce(rules.enabled, false) and not linked and not deposited,
    'referred_by', case when linked then jsonb_build_object(
      'name', (select display_name from public.profiles where id = own.referrer_id),
      'status', own.status, 'reward_cents', own.referred_reward_cents, 'expires_at', own.expires_at,
      'min_deposit_cents', own.min_deposit_cents,
      'referred_mode', own.referred_mode, 'referred_value', own.referred_value, 'referred_cap_cents', own.referred_cap_cents
    ) end,
    'earned_cents', coalesce((
      select sum(referrer_reward_cents) from public.referrals
      where casino_id = target_casino and referrer_id = target_player and status = 'paid'
    ), 0),
    'referrals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'name', p.display_name, 'status', r.status, 'reward_cents', r.referrer_reward_cents,
        'linked_at', r.linked_at, 'paid_at', r.paid_at, 'note', r.note
      ) order by r.linked_at desc)
      from (
        select * from public.referrals
        where casino_id = target_casino and referrer_id = target_player
        order by linked_at desc limit 100
      ) r join public.profiles p on p.id = r.referred_id
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.player_referral_overview(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.player_referral_overview(uuid, uuid) to service_role;

-- The house's latest referrals for its admins and cashiers.
create function public.house_referrals(target_casino uuid)
returns table (
  id uuid, status text, linked_at timestamptz, expires_at timestamptz, paid_at timestamptz, note text,
  referrer_name text, referrer_number integer, referred_name text, referred_number integer,
  deposit_cents bigint, referrer_reward_cents bigint, referred_reward_cents bigint
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.status, r.linked_at, r.expires_at, r.paid_at, r.note,
    referrer.display_name, referrer.player_number, referred.display_name, referred.player_number,
    r.deposit_cents, r.referrer_reward_cents, r.referred_reward_cents
  from public.referrals r
  join public.profiles referrer on referrer.id = r.referrer_id
  join public.profiles referred on referred.id = r.referred_id
  where (select public.can_operate_house(target_casino)) and r.casino_id = target_casino
  order by r.linked_at desc
  limit 200;
$$;
revoke all on function public.house_referrals(uuid) from public, anon, authenticated, service_role;
grant execute on function public.house_referrals(uuid) to authenticated;
