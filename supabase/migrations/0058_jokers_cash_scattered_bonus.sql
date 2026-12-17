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
