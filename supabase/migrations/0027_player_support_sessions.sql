create table public.player_support_sessions (
  id uuid primary key default gen_random_uuid(),
  casino_id uuid not null references public.casinos(id),
  player_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  ticket_hash text not null unique check (ticket_hash ~ '^[0-9a-f]{64}$'),
  session_hash text check (session_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz
);

alter table public.player_support_sessions enable row level security;
revoke all on public.player_support_sessions from public, anon, authenticated, service_role;
grant select, insert, update on public.player_support_sessions to service_role;
grant select on public.house_message_threads, public.house_messages to service_role;

create function public.redeem_player_support(target_slug text, ticket text, credential text)
returns uuid language sql volatile security invoker set search_path = '' as $$
  update public.player_support_sessions s
    set session_hash = credential, started_at = now()
  from public.casinos c, public.profiles actor, public.profiles player
  where s.ticket_hash = ticket and s.started_at is null and s.ended_at is null
    and s.created_at >= now() - interval '1 minute'
    and c.id = s.casino_id and c.slug = target_slug and c.status = 'active'
    and actor.id = s.actor_id and (actor.role = 'superadmin' or (actor.role = 'casino_admin' and actor.casino_id = c.id))
    and player.id = s.player_id and player.casino_id = c.id and player.role = 'player'
  returning s.id;
$$;

create function public.read_player_support(target_slug text, support_id uuid, credential text)
returns table (casino_id uuid, casino_name text, player_id uuid, display_name text, identity_number text, verified_at timestamptz, expires_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.name, player.id, player.display_name, player.identity_number, player.verified_at, s.started_at + interval '15 minutes'
  from public.player_support_sessions s
  join public.casinos c on c.id = s.casino_id
  join public.profiles actor on actor.id = s.actor_id
  join public.profiles player on player.id = s.player_id
  where s.id = support_id and s.session_hash = credential and s.ended_at is null
    and s.started_at >= now() - interval '15 minutes'
    and c.slug = target_slug and c.status = 'active'
    and (actor.role = 'superadmin' or (actor.role = 'casino_admin' and actor.casino_id = c.id))
    and player.casino_id = c.id and player.role = 'player';
$$;

revoke all on function public.redeem_player_support(text, text, text),
  public.read_player_support(text, uuid, text) from public, anon, authenticated;
grant execute on function public.redeem_player_support(text, text, text),
  public.read_player_support(text, uuid, text) to service_role;

-- Support reads the same balance calculation after validating the scoped session.
create or replace function public.read_player_wallet(target_casino uuid, target_player uuid)
returns table (total_cents bigint, withdrawable_cents bigint)
language plpgsql stable security invoker set search_path = '' as $$
declare
  entry record;
begin
  if current_user <> 'service_role' then
    if not (public.can_manage_house(target_casino) or coalesce(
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
grant execute on function public.read_player_wallet(uuid, uuid) to service_role;
