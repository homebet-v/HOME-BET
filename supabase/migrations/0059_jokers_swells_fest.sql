-- Fest uses the Jokers stake amounts with the classic 3x3 engine.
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
  elsif exists (select 1 from public.games where id = target_game and slug = 'clover-fest') then
    allowed_stakes := array[50000, 100000, 200000, 500000, 1000000, 2000000, 5000000, 7500000, 10000000];
  elsif exists (select 1 from public.games where id = target_game and slug in ('bufon-de-onix', 'jokers-2', 'jokers-swells-hot', 'jokers-swells-cash')) then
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

insert into public.games (slug, name, status)
values ('clover-fest', 'Joker''s Swells Fest', 'published')
on conflict (slug) do update
set name = excluded.name,
    status = excluded.status;

insert into public.game_versions (game_id, version, published_at)
select g.id, '1.0.0', statement_timestamp()
from public.games g
where g.slug = 'clover-fest'
on conflict (game_id, version) do update
set published_at = coalesce(public.game_versions.published_at, excluded.published_at);

insert into public.casino_games (casino_id, game_id, enabled)
select c.id, g.id, true
from public.casinos c
join public.games g on g.slug = 'clover-fest'
where c.slug = 'kairobet'
on conflict (casino_id, game_id) do update
set enabled = excluded.enabled;
