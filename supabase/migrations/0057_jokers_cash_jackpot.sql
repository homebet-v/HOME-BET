create table if not exists public.jokers_cash_jackpots (
  source_round_id uuid primary key references public.game_rounds(id),
  casino_id uuid not null references public.casinos(id),
  player_id uuid not null references public.profiles(id),
  game_id uuid not null references public.games(id),
  game_version_id uuid not null references public.game_versions(id),
  bet_cents bigint not null check (bet_cents > 0),
  board smallint[] not null check (cardinality(board) = 15),
  revealed jsonb not null default '[]'::jsonb,
  winner_multiplier smallint,
  payout_round_id uuid unique references public.game_rounds(id),
  check ((winner_multiplier is null) = (payout_round_id is null)),
  check (winner_multiplier in (8, 15, 25, 50, 100, 150))
);

create unique index if not exists jokers_cash_one_pending
  on public.jokers_cash_jackpots(casino_id, player_id, game_id)
  where winner_multiplier is null;

alter table public.jokers_cash_jackpots enable row level security;
revoke all on public.jokers_cash_jackpots from public, anon, authenticated, service_role;
grant select (source_round_id, casino_id, player_id, game_id, bet_cents, revealed, winner_multiplier)
  on public.jokers_cash_jackpots to service_role;

create or replace function public.open_jokers_cash_jackpot()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cards smallint[];
  tiers constant smallint[] := array[8, 15, 25, 50, 100, 150];
begin
  if not exists (select 1 from public.games where id = new.game_id and slug = 'jokers-swells-cash') then
    return new;
  end if;

  if exists (
    select 1 from public.jokers_cash_jackpots
    where casino_id = new.casino_id and player_id = new.player_id and game_id = new.game_id
      and winner_multiplier is null
  ) then raise exception 'Completá el Jackpot antes de volver a girar.'; end if;

  -- Only rounds calculated by the Jackpot-aware engine offer the extra prize.
  if new.detail #>> '{lastRound,cashJackpot}' is distinct from 'true'
    or not exists (
      select 1 from jsonb_array_elements(new.detail #> '{lastRound,wins}') as win
      where win->>'symbol' = '7' and win->>'count' in ('3', '4', '5')
    )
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

revoke all on function public.open_jokers_cash_jackpot() from public, anon, authenticated, service_role;
drop trigger if exists open_jokers_cash_jackpot on public.game_rounds;
create trigger open_jokers_cash_jackpot after insert on public.game_rounds
  for each row when (new.bet_cents > 0 and new.status = 'settled')
  execute function public.open_jokers_cash_jackpot();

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
        and c.status = 'active' and g.slug = 'jokers-swells-cash' and g.status = 'published'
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

revoke all on function public.reveal_jokers_cash_jackpot(uuid, uuid, uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.reveal_jokers_cash_jackpot(uuid, uuid, uuid, uuid, integer) to service_role;

notify pgrst, 'reload schema';
