create function public.cashier_support_allowed(target_casino uuid, actor_id uuid, issued_at timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.active_internal_cashier(target_casino, actor_id) and exists (
    select 1 from public.cashier_plans p
    where p.casino_id = target_casino and p.auth_user_id = actor_id
      and p.access_changed_at <= issued_at
  );
$$;
revoke all on function public.cashier_support_allowed(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.cashier_support_allowed(uuid, uuid, timestamptz) to service_role;

create or replace function public.redeem_player_support(target_slug text, ticket text, credential text)
returns uuid language sql volatile security invoker set search_path = '' as $$
  update public.player_support_sessions s
    set session_hash = credential, started_at = now()
  from public.casinos c, public.profiles actor, public.profiles player
  where s.ticket_hash = ticket and s.started_at is null and s.ended_at is null
    and s.created_at >= now() - interval '1 minute'
    and c.id = s.casino_id and c.slug = target_slug and c.status = 'active'
    and actor.id = s.actor_id and (
      actor.role = 'superadmin'
      or (actor.role = 'casino_admin' and actor.casino_id = c.id)
      or (actor.role = 'cashier' and public.cashier_support_allowed(c.id, actor.id, s.created_at))
    )
    and player.id = s.player_id and player.casino_id = c.id and player.role = 'player'
  returning s.id;
$$;

create or replace function public.read_player_support(target_slug text, support_id uuid, credential text)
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
    and (
      actor.role = 'superadmin'
      or (actor.role = 'casino_admin' and actor.casino_id = c.id)
      or (actor.role = 'cashier' and public.cashier_support_allowed(c.id, actor.id, s.created_at))
    )
    and player.casino_id = c.id and player.role = 'player';
$$;
