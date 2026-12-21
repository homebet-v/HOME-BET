insert into public.games (slug, name, status)
values ('salon-esmeralda', 'Salón Esmeralda', 'published')
on conflict (slug) do update set name = excluded.name, status = excluded.status;

insert into public.game_versions (game_id, version, published_at)
select id, '1.0.0', statement_timestamp() from public.games where slug = 'salon-esmeralda'
on conflict (game_id, version) do update
set published_at = coalesce(public.game_versions.published_at, excluded.published_at);

insert into public.casino_games (casino_id, game_id, enabled)
select c.id, g.id, true from public.casinos c
join public.games g on g.slug = 'salon-esmeralda'
where c.slug = 'kairobet'
on conflict (casino_id, game_id) do update set enabled = excluded.enabled;

create function public.settle_house_dice(
  target_casino uuid, target_player uuid, target_game uuid, target_version uuid,
  target_round uuid, wager_cents bigint, prediction text, first_die integer, second_die integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  stored public.game_rounds;
  total_cents bigint;
  dice_total integer;
  winning_choice text;
  multiplier integer;
  payout bigint;
begin
  if target_round is null or wager_cents is null
    or wager_cents not in (50000,100000,250000,500000,750000,1000000,2000000,5000000,10000000)
    or prediction is null or prediction not in ('under','seven','over')
    or first_die is null or first_die not between 1 and 6
    or second_die is null or second_die not between 1 and 6
    or not exists (
      select 1 from public.games g
      join public.casino_games cg on cg.game_id = g.id and cg.casino_id = target_casino and cg.enabled
      join public.game_versions v on v.game_id = g.id and v.id = target_version and v.published_at is not null
      where g.id = target_game and g.slug = 'salon-esmeralda' and g.status = 'published'
    ) then raise exception 'Apuesta no permitida.'; end if;

  perform 1 from public.profiles p join public.casinos c on c.id = p.casino_id
    where p.id = target_player and p.casino_id = target_casino and p.role = 'player'
      and p.verified_at is not null and c.status = 'active' for update of p;
  if not found then raise exception 'Operación no autorizada'; end if;

  select coalesce(sum(amount_cents), 0) into total_cents from public.ledger_entries
    where casino_id = target_casino and player_id = target_player;
  select * into stored from public.game_rounds
    where id = target_round and casino_id = target_casino and player_id = target_player and game_id = target_game;
  if found then
    if stored.bet_cents <> wager_cents or stored.detail->>'choice' is distinct from prediction
      then raise exception 'Apuesta no permitida.'; end if;
  else
    if wager_cents > total_cents then raise exception 'No hay fichas suficientes.'; end if;
    dice_total := first_die + second_die;
    winning_choice := case when dice_total < 7 then 'under' when dice_total = 7 then 'seven' else 'over' end;
    multiplier := case when prediction <> winning_choice then 0 when prediction = 'seven' then 5 else 2 end;
    payout := wager_cents * multiplier;
    insert into public.game_rounds (id, casino_id, player_id, game_id, game_version_id, status, bet_cents, payout_cents, detail)
      values (target_round, target_casino, target_player, target_game, target_version, 'settled', wager_cents, payout,
        jsonb_build_object('choice', prediction, 'result', jsonb_build_object('dice', jsonb_build_array(first_die, second_die), 'total', dice_total, 'multiplier', multiplier)))
      returning * into stored;
    insert into public.ledger_entries (casino_id, player_id, game_round_id, kind, amount_cents)
      values (target_casino, target_player, target_round, 'stake', -wager_cents);
    if payout > 0 then
      insert into public.ledger_entries (casino_id, player_id, game_round_id, kind, amount_cents)
        values (target_casino, target_player, target_round, 'win', payout);
    end if;
    total_cents := total_cents - wager_cents + payout;
  end if;

  return jsonb_build_object('balanceCents', total_cents, 'round', stored.detail ||
    jsonb_build_object('id', stored.id, 'wagerCents', stored.bet_cents, 'payoutCents', stored.payout_cents));
end;
$$;
revoke all on function public.settle_house_dice(uuid,uuid,uuid,uuid,uuid,bigint,text,integer,integer) from public, anon, authenticated;
grant execute on function public.settle_house_dice(uuid,uuid,uuid,uuid,uuid,bigint,text,integer,integer) to service_role;
