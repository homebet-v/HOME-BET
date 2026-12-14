create function public.house_player_game_result(target_casino uuid, target_player uuid)
returns text language sql stable security definer set search_path = '' as $$
  select (
    select (-coalesce(sum(l.amount_cents), 0))::text
    from public.ledger_entries l
    join public.game_rounds r on r.id = l.game_round_id and r.casino_id = l.casino_id
      and r.player_id = l.player_id and r.status = 'settled'
    where l.casino_id = target_casino and l.player_id = p.id and l.kind in ('stake', 'win')
  )
  from public.profiles p
  where public.can_operate_house(target_casino)
    and p.id = target_player and p.casino_id = target_casino and p.role = 'player';
$$;
revoke all on function public.house_player_game_result(uuid, uuid) from public, anon, authenticated;
grant execute on function public.house_player_game_result(uuid, uuid) to authenticated;
