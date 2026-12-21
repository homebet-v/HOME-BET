-- Joker's Swells Winter clones Cash (same cash jackpot) and Joker's Swells Midnight
-- clones Jokers Dice. Both play on the same stakes as the rest of the Jokers family.
create or replace function public.settle_house_slot(
  target_casino uuid, target_player uuid, target_game uuid, target_version uuid, target_round uuid,
  stake_cents bigint, payout_cents bigint, expected_free integer, expected_pending bigint,
  next_free integer, next_feature_bet bigint, next_feature_rtp integer, next_pending bigint, round_detail jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  state public.player_slot_states;
  stored jsonb;
  entry record;
  total_cents bigint := 0;
  withdrawable_cents bigint := 0;
  played bigint;
  standard_stakes constant bigint[] := array[1000, 2500, 5000, 10000, 25000, 50000];
  allowed_stakes bigint[] := standard_stakes;
  is_jokers boolean := false;
  result jsonb;
begin
  if target_round is null or stake_cents is null or stake_cents < 0 or payout_cents is null or payout_cents < 0
    or next_free is null or next_free not between 0 and 5
    or next_feature_bet is null or next_feature_bet < 0
    or next_feature_rtp is null or next_feature_rtp not between 8000 and 9800
    or (next_pending is not null and next_pending < 1)
    or round_detail is null or octet_length(round_detail::text) > 48000
    or not exists (
      select 1 from public.profiles p
      join public.casinos c on c.id = p.casino_id
      where p.id = target_player and p.casino_id = target_casino and p.role = 'player'
        and p.verified_at is not null and c.status = 'active'
    ) or not exists (
      select 1 from public.games g
      join public.game_versions v on v.game_id = g.id and v.id = target_version
      join public.casino_games cg on cg.game_id = g.id and cg.casino_id = target_casino and cg.enabled
      where g.id = target_game and g.status = 'published'
    )
  then raise exception 'Operación no autorizada'; end if;

  select detail into stored from public.game_rounds
  where id = target_round and casino_id = target_casino and player_id = target_player and game_id = target_game;
  if found then return stored; end if;
  if exists (select 1 from public.game_rounds where id = target_round) then raise exception 'Operación no autorizada'; end if;

  perform 1 from public.profiles where id = target_player and casino_id = target_casino for update;
  insert into public.player_slot_states (casino_id, player_id, game_id)
  values (target_casino, target_player, target_game)
  on conflict do nothing;
  select * into state from public.player_slot_states
  where casino_id = target_casino and player_id = target_player and game_id = target_game
  for update;

  if state.free_spins is distinct from expected_free or state.pending_bonus_cents is distinct from expected_pending then
    raise exception 'La jugada cambió. Probá de nuevo.';
  end if;
  if state.pending_bonus_cents is not null then raise exception 'Elegí el premio del bono antes de girar.'; end if;

  played := case when state.free_spins > 0 then state.feature_bet_cents else stake_cents end;
  if state.free_spins > 0 and stake_cents <> 0 then raise exception 'Operación no autorizada'; end if;
  if exists (select 1 from public.games where id = target_game and slug = 'olympus-gold-ii') then
    allowed_stakes := array[50000, 100000, 500000, 1000000, 2500000, 5000000, 10000000];
  elsif exists (select 1 from public.games where id = target_game and slug in ('clover-fest', 'buffalo-thunder-ii')) then
    allowed_stakes := array[50000, 100000, 200000, 500000, 1000000, 2000000, 5000000, 7500000, 10000000];
  elsif exists (
    select 1 from public.games where id = target_game and slug in (
      'bufon-de-onix', 'jokers-2', 'jokers-swells-hot', 'jokers-swells-cash',
      'jokers-swells-winter', 'jokers-swells-midnight'
    )
  ) then
    allowed_stakes := array[50000, 100000, 200000, 500000, 1000000, 2000000, 5000000, 7500000, 10000000];
    is_jokers := true;
  end if;
  if not (played = any(allowed_stakes) or (state.free_spins > 0 and played = any(standard_stakes))) then
    raise exception 'Apuesta no permitida.';
  end if;
  if (round_detail->>'betCents')::bigint is distinct from played
    or (round_detail->>'payoutCents')::bigint is distinct from payout_cents
    or (round_detail->>'isFree')::boolean is distinct from (state.free_spins > 0)
  then raise exception 'Operación no autorizada'; end if;
  if payout_cents > played * 20000 then raise exception 'El premio supera el máximo.'; end if;
  if state.free_spins = 0 and next_free = 5 then
    if next_feature_bet <> stake_cents or next_feature_rtp <> 9600 then raise exception 'Operación no autorizada'; end if;
  elsif next_feature_bet <> state.feature_bet_cents or next_feature_rtp <> state.feature_rtp_bps then
    raise exception 'Operación no autorizada';
  end if;
  if state.free_spins = 0 and next_free not in (0, 5) then raise exception 'Operación no autorizada'; end if;
  if state.free_spins > 0 and next_free <> state.free_spins - 1 then raise exception 'Operación no autorizada'; end if;
  if next_pending is not null and (
    state.free_spins > 0 or next_free <> 0 or next_pending > stake_cents * 5
    or (payout_cents <> 0 and (not is_jokers or (round_detail->>'kind') is distinct from 'bonus'))
  ) then
    raise exception 'Operación no autorizada';
  end if;

  for entry in
    select kind, amount_cents from public.ledger_entries
    where casino_id = target_casino and player_id = target_player
    order by created_at, ledger_position
  loop
    total_cents := total_cents + entry.amount_cents;
    if (entry.kind = 'win' and entry.amount_cents > 0) or entry.kind = 'withdrawal' then
      withdrawable_cents := withdrawable_cents + entry.amount_cents;
    end if;
    withdrawable_cents := greatest(0, least(total_cents, withdrawable_cents));
  end loop;
  if stake_cents > total_cents then raise exception 'No hay fichas suficientes.'; end if;

  total_cents := total_cents - stake_cents + payout_cents;
  result := jsonb_build_object(
    'balanceCents', total_cents,
    'freeSpins', next_free,
    'featureBetCents', next_feature_bet,
    'featureRtpBps', next_feature_rtp,
    'pendingBonusCents', next_pending,
    'lastRound', round_detail
  );

  insert into public.game_rounds (id, casino_id, player_id, game_id, game_version_id, status, bet_cents, payout_cents, detail)
  values (target_round, target_casino, target_player, target_game, target_version, 'settled', stake_cents, payout_cents, result);
  if stake_cents > 0 then
    insert into public.ledger_entries (casino_id, player_id, game_round_id, kind, amount_cents)
    values (target_casino, target_player, target_round, 'stake', -stake_cents);
  end if;
  if payout_cents > 0 then
    insert into public.ledger_entries (casino_id, player_id, game_round_id, kind, amount_cents)
    values (target_casino, target_player, target_round, 'win', payout_cents);
  end if;
  update public.player_slot_states
  set free_spins = next_free, feature_bet_cents = next_feature_bet, feature_rtp_bps = next_feature_rtp, pending_bonus_cents = next_pending
  where casino_id = target_casino and player_id = target_player and game_id = target_game;
  return result;
end;
$$;

-- Winter gets its own independent cash jackpot pool, same mechanics as Cash.
create or replace function public.open_jokers_cash_jackpot()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cards smallint[];
  tiers constant smallint[] := array[8, 15, 25, 50, 100, 150];
begin
  if not exists (select 1 from public.games where id = new.game_id and slug in ('jokers-swells-cash', 'jokers-swells-winter')) then
    return new;
  end if;

  if exists (
    select 1 from public.jokers_cash_jackpots
    where casino_id = new.casino_id and player_id = new.player_id and game_id = new.game_id
      and winner_multiplier is null
  ) then raise exception 'Completá el Jackpot antes de volver a girar.'; end if;

  -- Only rounds calculated by the Jackpot-aware engine offer the extra prize.
  if new.detail #>> '{lastRound,cashJackpot}' is distinct from 'true'
    or (
      select count(*) from jsonb_array_elements_text(new.detail #> '{lastRound,grid}') as symbol
      where symbol = '7'
    ) < 3
  then return new; end if;

  select array_agg(multiplier order by gen_random_uuid()) into cards
  from (
    select multiplier from unnest(tiers) as multiplier cross join generate_series(1, 2)
    union all
    select multiplier from (select multiplier from unnest(tiers) as multiplier order by gen_random_uuid() limit 3) as extra
  ) as tiles;

  insert into public.jokers_cash_jackpots
    (source_round_id, casino_id, player_id, game_id, game_version_id, bet_cents, board)
  values (new.id, new.casino_id, new.player_id, new.game_id, new.game_version_id, new.bet_cents, cards);
  return new;
end;
$$;

create or replace function public.reveal_jokers_cash_jackpot(
  target_casino uuid, target_player uuid, target_game uuid, target_round uuid, target_cell integer
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  jackpot public.jokers_cash_jackpots;
  chosen_multiplier smallint;
  reward_cents bigint;
  total_cents bigint;
  award_id uuid;
begin
  if target_cell is null or target_cell not between 0 and 14
    or not exists (
      select 1 from public.casino_games cg
      join public.games g on g.id = cg.game_id
      join public.casinos c on c.id = cg.casino_id
      where cg.casino_id = target_casino and cg.game_id = target_game and cg.enabled
        and c.status = 'active' and g.slug in ('jokers-swells-cash', 'jokers-swells-winter') and g.status = 'published'
    )
  then raise exception 'Operación no autorizada'; end if;

  perform 1 from public.profiles
    where id = target_player and casino_id = target_casino and role = 'player' and verified_at is not null
    for update;
  if not found then raise exception 'Operación no autorizada'; end if;

  select * into jackpot from public.jokers_cash_jackpots
    where source_round_id = target_round and casino_id = target_casino
      and player_id = target_player and game_id = target_game
    for update;
  if not found then raise exception 'No hay un Jackpot para revelar.'; end if;

  if jackpot.winner_multiplier is null and not exists (
    select 1 from jsonb_array_elements(jackpot.revealed) as pick
    where (pick->>'cell')::integer = target_cell
  ) then
    chosen_multiplier := jackpot.board[target_cell + 1];
    jackpot.revealed := jackpot.revealed || jsonb_build_array(jsonb_build_object('cell', target_cell, 'multiplier', chosen_multiplier));
    if (select count(*) from jsonb_array_elements(jackpot.revealed) as pick where (pick->>'multiplier')::smallint = chosen_multiplier) = 3 then
      jackpot.winner_multiplier := chosen_multiplier;
      reward_cents := jackpot.bet_cents * chosen_multiplier;
      award_id := gen_random_uuid();
      insert into public.game_rounds (id, casino_id, player_id, game_id, game_version_id, status, bet_cents, payout_cents, detail)
      values (award_id, target_casino, target_player, target_game, jackpot.game_version_id, 'settled', 0, reward_cents,
        jsonb_build_object('kind', 'jackpot', 'sourceRoundId', target_round, 'multiplier', chosen_multiplier));
      insert into public.ledger_entries (casino_id, player_id, game_round_id, kind, amount_cents)
      values (target_casino, target_player, award_id, 'win', reward_cents);
      jackpot.payout_round_id := award_id;
    end if;

    update public.jokers_cash_jackpots
      set revealed = jackpot.revealed, winner_multiplier = jackpot.winner_multiplier, payout_round_id = jackpot.payout_round_id
      where source_round_id = target_round;
  end if;

  select coalesce(sum(amount_cents), 0) into total_cents from public.ledger_entries
    where casino_id = target_casino and player_id = target_player;
  return jsonb_build_object('balanceCents', total_cents, 'jackpot', jsonb_build_object(
    'id', target_round, 'betCents', jackpot.bet_cents, 'revealed', jackpot.revealed,
    'winnerMultiplier', jackpot.winner_multiplier
  ));
end;
$$;

insert into public.games (slug, name, status)
values
  ('jokers-swells-winter', 'Joker''s Swells Winter', 'published'),
  ('jokers-swells-midnight', 'Joker''s Swells Midnight', 'published')
on conflict (slug) do update
set name = excluded.name,
    status = excluded.status;

insert into public.game_versions (game_id, version, published_at)
select g.id, '1.0.0-demo', statement_timestamp()
from public.games g
where g.slug in ('jokers-swells-winter', 'jokers-swells-midnight')
on conflict (game_id, version) do update
set published_at = coalesce(public.game_versions.published_at, excluded.published_at);

insert into public.casino_games (casino_id, game_id, enabled)
select c.id, g.id, true
from public.casinos c
join public.games g on g.slug in ('jokers-swells-winter', 'jokers-swells-midnight')
where c.slug = 'kairobet'
on conflict (casino_id, game_id) do update
set enabled = excluded.enabled;
