create table public.player_restrictions (
  player_id uuid primary key,
  casino_id uuid not null references public.casinos(id),
  deposit_blocked boolean not null default false,
  withdrawal_blocked boolean not null default false,
  permanently_blocked boolean not null default false,
  last_ip inet,
  blocked_ip inet,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  foreign key (player_id, casino_id) references public.profiles(id, casino_id) on delete cascade
);

create index player_restrictions_ip_idx on public.player_restrictions (casino_id, blocked_ip)
  where blocked_ip is not null;
alter table public.player_restrictions enable row level security;
revoke all on public.player_restrictions from public, anon, authenticated, service_role;

create function public.read_house_player_restrictions(target_casino uuid, target_player uuid)
returns table (deposit_blocked boolean, withdrawal_blocked boolean, permanently_blocked boolean, ip_blocked boolean, has_ip boolean)
language sql stable security definer set search_path = '' as $$
  select coalesce(r.deposit_blocked, false), coalesce(r.withdrawal_blocked, false),
    coalesce(r.permanently_blocked, false), r.blocked_ip is not null, r.last_ip is not null
  from public.profiles p
  left join public.player_restrictions r on r.player_id = p.id and r.casino_id = p.casino_id
  where p.id = target_player and p.casino_id = target_casino and p.role = 'player'
    and public.can_manage_house(target_casino);
$$;

create function public.set_house_player_restriction(target_casino uuid, target_player uuid, restriction text, enabled boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_house(target_casino) or enabled is null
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

create function public.read_player_portal_restrictions(target_casino uuid, target_player uuid, source_ip inet)
returns table (deposit_blocked boolean, withdrawal_blocked boolean, permanently_blocked boolean, ip_blocked boolean)
language sql stable security definer set search_path = '' as $$
  select coalesce(r.deposit_blocked, false), coalesce(r.withdrawal_blocked, false), coalesce(r.permanently_blocked, false),
    exists (select 1 from public.player_restrictions b where b.casino_id = target_casino and b.blocked_ip = source_ip)
  from (select 1) as scope
  left join public.player_restrictions r on r.casino_id = target_casino and r.player_id = target_player;
$$;

create function public.record_player_connection_ip(target_casino uuid, target_player uuid, source_ip inet)
returns void language sql security definer set search_path = '' as $$
  insert into public.player_restrictions as r (casino_id, player_id, last_ip)
  select p.casino_id, p.id, source_ip from public.profiles p
  where p.casino_id = target_casino and p.id = target_player and p.role = 'player' and source_ip is not null
  on conflict (player_id) do update set last_ip = excluded.last_ip
  where r.casino_id = excluded.casino_id and r.last_ip is distinct from excluded.last_ip;
$$;

create function public.enforce_player_restrictions()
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

  if settings.permanently_blocked then
    raise sqlstate 'PT423' using message = 'La cuenta está bloqueada';
  elsif tg_argv[0] = 'deposit' and settings.deposit_blocked then
    raise sqlstate 'PT423' using message = 'Las cargas están bloqueadas';
  elsif tg_argv[0] = 'withdrawal' and settings.withdrawal_blocked then
    raise sqlstate 'PT423' using message = 'Los retiros están bloqueados';
  end if;
  return new;
end;
$$;

create trigger guard_player_deposit before insert on public.deposit_requests
for each row execute function public.enforce_player_restrictions('deposit');
create trigger guard_player_withdrawal before insert on public.withdrawal_requests
for each row execute function public.enforce_player_restrictions('withdrawal');
create trigger guard_player_round before insert on public.game_rounds
for each row execute function public.enforce_player_restrictions('round');
create trigger guard_player_message before insert on public.house_messages
for each row execute function public.enforce_player_restrictions('message');

revoke all on function public.read_house_player_restrictions(uuid, uuid),
  public.set_house_player_restriction(uuid, uuid, text, boolean) from public, anon;
grant execute on function public.read_house_player_restrictions(uuid, uuid),
  public.set_house_player_restriction(uuid, uuid, text, boolean) to authenticated;
revoke all on function public.read_player_portal_restrictions(uuid, uuid, inet),
  public.record_player_connection_ip(uuid, uuid, inet), public.enforce_player_restrictions() from public, anon, authenticated;
grant execute on function public.read_player_portal_restrictions(uuid, uuid, inet),
  public.record_player_connection_ip(uuid, uuid, inet) to service_role;
