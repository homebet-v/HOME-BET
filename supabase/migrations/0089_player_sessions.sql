-- One session per player.
--
-- When a player signs in, the server closes the player's other Supabase Auth
-- sessions and records the new one here. A device whose session was closed is
-- signed out on its next request; this table lets the house page tell it that
-- the account was opened somewhere else. Admins, cashiers and superadmins are
-- not limited.

create table public.player_sessions (
  casino_id uuid not null,
  player_id uuid not null,
  session_id uuid not null,
  started_at timestamptz not null default now(),
  primary key (casino_id, player_id),
  foreign key (player_id, casino_id) references public.profiles (id, casino_id) on delete cascade
);
comment on table public.player_sessions is
  'Latest Supabase Auth session of each player. Written by claim_player_session at sign-in.';

alter table public.player_sessions enable row level security;
revoke all on public.player_sessions from public, anon, authenticated, service_role;

create function public.claim_player_session(target_casino uuid, target_player uuid, target_session uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if target_session is null or not exists (
    select 1 from public.profiles where id = target_player and casino_id = target_casino and role = 'player'
  ) then
    raise exception 'Operation not authorized';
  end if;

  insert into public.player_sessions (casino_id, player_id, session_id)
  values (target_casino, target_player, target_session)
  on conflict (casino_id, player_id) do update set session_id = excluded.session_id, started_at = now();

  -- Open pages of the replaced session reload and show why they were signed out.
  begin
    perform realtime.send(
      '{}'::jsonb, 'session_replaced',
      'house-chat:player:' || target_casino::text || ':' || target_player::text, true
    );
  exception when others then
    -- The sign-in stands: those pages find out on their next request.
    null;
  end;
end;
$$;
revoke all on function public.claim_player_session(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.claim_player_session(uuid, uuid, uuid) to service_role;

-- True when the player signed in again after this session started.
create function public.player_session_replaced(target_casino uuid, target_player uuid, target_session uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.player_sessions
    where casino_id = target_casino and player_id = target_player and session_id <> target_session
  );
$$;
revoke all on function public.player_session_replaced(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.player_session_replaced(uuid, uuid, uuid) to service_role;
