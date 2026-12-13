alter table public.cashier_plans
  add column auth_user_id uuid unique references auth.users(id) on delete set null,
  add column phone text check (length(phone) <= 32),
  add column suspended_at timestamptz,
  add column last_login_at timestamptz,
  add column password_changed_at timestamptz,
  add column access_changed_at timestamptz not null default now();

-- Commercial access fees are optional. Financial operations use their own records.
alter table public.cashier_plans drop constraint cashier_plans_check1;
alter table public.cashier_plans add constraint cashier_affiliate_business_required
  check (mode <> 'affiliate' or length(trim(coalesce(business_name, ''))) > 0);

create table public.cashier_access_events (
  id bigint generated always as identity primary key,
  casino_id uuid not null references public.casinos(id),
  cashier_id uuid not null references public.cashier_plans(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null,
  kind text not null check (kind in ('enabled', 'password_changed', 'suspended', 'reactivated')),
  created_at timestamptz not null default now()
);

alter table public.cashier_access_events enable row level security;
revoke all on public.cashier_access_events from public, anon, authenticated;
grant select on public.cashier_access_events to authenticated;
create policy cashier_access_events_read on public.cashier_access_events for select to authenticated
  using (public.can_manage_house(casino_id));
create index cashier_access_events_house_recent on public.cashier_access_events (casino_id, created_at desc);

drop function public.upsert_cashier_plan(uuid, jsonb);
drop policy cashier_plans_create on public.cashier_plans;
drop policy cashier_plans_update on public.cashier_plans;
revoke insert, update on public.cashier_plans from authenticated;

create function public.prepare_cashier_access(target_casino uuid, plan jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  cashier_id uuid;
begin
  if not public.can_manage_house(target_casino)
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active') then
    raise exception 'Operation not authorized';
  end if;

  insert into public.cashier_plans as existing (
    casino_id, name, email, mode, phone, business_name, agreement, access_price_pyg, chip_limit
  ) values (
    target_casino, plan ->> 'name', plan ->> 'email', plan ->> 'mode', plan ->> 'phone',
    plan ->> 'business_name', plan ->> 'agreement', (plan ->> 'access_price_pyg')::bigint, (plan ->> 'chip_limit')::bigint
  )
  on conflict (casino_id, email) do nothing
  returning existing.id into cashier_id;
  return cashier_id;
end;
$$;

-- Auth writes credentials and server-controlled app metadata in separate statements.
-- At commit the cashier link, credential change and audit event succeed together.
create function public.sync_cashier_auth()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cashier public.cashier_plans%rowtype;
  metadata jsonb;
  actor uuid;
  event_kind text;
begin
  if tg_op = 'UPDATE' then
    if new.encrypted_password is not distinct from old.encrypted_password
      and new.email is not distinct from old.email then return new; end if;
    if coalesce(old.email, '') not like '%@cashiers.homebet.example'
      and coalesce(new.email, '') not like '%@cashiers.homebet.example' then return new; end if;
  elsif coalesce(new.email, '') not like '%@cashiers.homebet.example' then
    return new;
  end if;

  select raw_app_meta_data into metadata from auth.users where id = new.id;
  if metadata ->> 'cashier_plan_id' is null then
    raise exception 'Cashier credentials are managed by the house';
  end if;
  if tg_op = 'UPDATE' then
    if new.email is distinct from old.email or metadata ->> 'cashier_password_change' is not distinct from
      old.raw_app_meta_data ->> 'cashier_password_change' then
      raise exception 'Cashier credentials are managed by the house';
    end if;
  end if;

  actor := (metadata ->> 'cashier_access_actor')::uuid;
  select * into cashier from public.cashier_plans
  where id = (metadata ->> 'cashier_plan_id')::uuid for update;
  if not found or not exists (
    select 1 from public.profiles p where p.id = actor and (
      p.role = 'superadmin' or (p.role = 'casino_admin' and p.casino_id = cashier.casino_id)
    )
  ) or not exists (
    select 1 from public.casinos where id = cashier.casino_id and status = 'active'
  ) or new.email is distinct from (
    encode(sha256(convert_to(cashier.casino_id::text || ':' || lower(trim(cashier.email)), 'UTF8')), 'hex')
      || '@cashiers.homebet.example'
  ) then
    raise exception 'Operation not authorized';
  end if;

  if tg_op = 'INSERT' and cashier.auth_user_id is null then
    update public.cashier_plans set auth_user_id = new.id, suspended_at = null,
      access_changed_at = clock_timestamp() where id = cashier.id;
    event_kind := 'enabled';
  elsif tg_op = 'UPDATE' and cashier.auth_user_id = new.id then
    update public.cashier_plans set password_changed_at = clock_timestamp(),
      access_changed_at = clock_timestamp() where id = cashier.id;
    event_kind := 'password_changed';
  else
    raise exception 'Cashier account does not match';
  end if;

  insert into public.cashier_access_events (casino_id, cashier_id, actor_id, actor_name, kind)
    select cashier.casino_id, cashier.id, actor,
      coalesce(nullif(p.display_name, ''), case when p.role = 'superadmin' then 'Homebet' else 'Administración de la casa' end),
      event_kind from public.profiles p where p.id = actor;
  return new;
end;
$$;

create constraint trigger sync_cashier_auth
after insert or update of encrypted_password, email on auth.users
deferrable initially deferred for each row execute function public.sync_cashier_auth();

create function public.set_cashier_suspension(target_casino uuid, target_cashier uuid, suspend boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_house(target_casino)
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active') then
    return false;
  end if;
  update public.cashier_plans
  set suspended_at = case when suspend then clock_timestamp() end, access_changed_at = clock_timestamp()
  where id = target_cashier and casino_id = target_casino and auth_user_id is not null
    and (suspended_at is not null) is distinct from suspend;
  if not found then return false; end if;
  insert into public.cashier_access_events (casino_id, cashier_id, actor_id, actor_name, kind)
    select target_casino, target_cashier, p.id,
      coalesce(nullif(p.display_name, ''), case when p.role = 'superadmin' then 'Homebet' else 'Administración de la casa' end),
      case when suspend then 'suspended' else 'reactivated' end
    from public.profiles p where p.id = auth.uid();
  return true;
end;
$$;

create function public.cashier_access(target_casino uuid, record_login boolean default false)
returns table (name text, email text, mode text, chip_limit bigint)
language plpgsql security definer set search_path = '' as $$
declare
  cashier public.cashier_plans%rowtype;
begin
  select p.* into cashier
  from public.cashier_plans p
  join public.casinos c on c.id = p.casino_id and c.status = 'active'
  join auth.sessions s on s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = p.auth_user_id
  where p.casino_id = target_casino and p.auth_user_id = auth.uid()
    and p.suspended_at is null and s.created_at >= p.access_changed_at;
  if not found then return; end if;
  if record_login then
    update public.cashier_plans p set last_login_at = greatest(p.last_login_at, s.created_at)
    from auth.sessions s
    where p.id = cashier.id and p.suspended_at is null and p.access_changed_at = cashier.access_changed_at
      and s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = p.auth_user_id;
    if not found then return; end if;
  end if;
  return query select cashier.name, cashier.email, cashier.mode, cashier.chip_limit;
end;
$$;

revoke all on function public.sync_cashier_auth() from public, anon, authenticated;
revoke all on function public.prepare_cashier_access(uuid, jsonb),
  public.set_cashier_suspension(uuid, uuid, boolean), public.cashier_access(uuid, boolean) from public, anon;
grant execute on function public.prepare_cashier_access(uuid, jsonb),
  public.set_cashier_suspension(uuid, uuid, boolean), public.cashier_access(uuid, boolean) to authenticated;
