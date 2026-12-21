-- A Mines board remains private to the service role until the round settles.
create table if not exists public.player_mines_rounds (
  round_id uuid primary key references public.game_rounds(id),
  casino_id uuid not null references public.casinos(id),
  player_id uuid not null,
  game_id uuid not null references public.games(id),
  state jsonb not null,
  phase text generated always as (state->>'phase') stored,
  revision integer not null default 0 check (revision >= 0),
  created_at timestamptz not null default now(),
  foreign key (player_id, casino_id) references public.profiles(id, casino_id),
  check (phase in ('playing', 'lost', 'cashed'))
);

create unique index if not exists player_mines_one_open_round
  on public.player_mines_rounds(casino_id, player_id, game_id) where phase = 'playing';
create index if not exists player_mines_history
  on public.player_mines_rounds(casino_id, player_id, game_id, created_at desc);

alter table public.player_mines_rounds enable row level security;
revoke all on public.player_mines_rounds from public, anon, authenticated, service_role;
grant select on public.player_mines_rounds to service_role;

create or replace function public.apply_house_mines_round(
  target_casino uuid, target_player uuid, target_game uuid, target_version uuid,
  target_round uuid, expected_revision integer, next_state jsonb
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  current_round public.player_mines_rounds;
  total_cents bigint;
  wager bigint;
  payout bigint;
  next_phase text;
  mine_count integer;
  gem_count integer;
  previous_gems integer;
  possible numeric := 1;
  surviving numeric := 1;
  expected_payout bigint;
  public_detail jsonb;
begin
  if target_round is null or not exists (
    select 1 from public.games where id = target_game and slug = 'minas'
  ) then raise exception 'Operación no autorizada'; end if;

  -- The same player lock serializes ledger changes across all house games.
  perform 1 from public.profiles p
    join public.casinos c on c.id = p.casino_id
    where p.id = target_player and p.casino_id = target_casino
      and p.role = 'player' and p.verified_at is not null and c.status = 'active'
    for update of p;
  if not found then raise exception 'Operación no autorizada'; end if;

  select coalesce(sum(amount_cents), 0) into total_cents
  from public.ledger_entries where casino_id = target_casino and player_id = target_player;

  select * into current_round from public.player_mines_rounds
  where round_id = target_round and casino_id = target_casino and player_id = target_player and game_id = target_game
  for update;

  if expected_revision is null then
    -- Replayed starts and a second tab reuse the outstanding round.
    if found or exists (
      select 1 from public.player_mines_rounds
      where casino_id = target_casino and player_id = target_player and game_id = target_game and phase = 'playing'
    ) then return total_cents; end if;
    if not exists (
      select 1 from public.games g
      join public.casino_games cg on cg.game_id = g.id and cg.casino_id = target_casino and cg.enabled
      join public.game_versions v on v.game_id = g.id and v.id = target_version and v.published_at is not null
      where g.id = target_game and g.status = 'published'
    ) then raise exception 'Este juego no está habilitado en la casa.'; end if;
  else
    if not found then raise exception 'No hay una ronda de Minas activa.'; end if;
    if current_round.phase <> 'playing' then return total_cents; end if;
    if current_round.revision <> expected_revision then raise exception 'La jugada cambió. Probá de nuevo.'; end if;
  end if;

  if next_state is null or jsonb_typeof(next_state) <> 'object'
    or jsonb_typeof(next_state->'mines') is distinct from 'array'
    or jsonb_typeof(next_state->'gems') is distinct from 'array'
    or octet_length(next_state::text) > 4000
  then raise exception 'Operación no autorizada'; end if;

  wager := (next_state->>'wagerCents')::bigint;
  payout := (next_state->>'payoutCents')::bigint;
  next_phase := next_state->>'phase';
  mine_count := jsonb_array_length(next_state->'mines');
  gem_count := jsonb_array_length(next_state->'gems');

  if wager is null or wager not between 100 and 10000000
    or payout is null or payout < 0
    or next_phase is null or next_phase not in ('playing', 'lost', 'cashed')
    or mine_count not in (3, 5, 8) or gem_count > 25 - mine_count
    or exists (
      select 1 from jsonb_array_elements_text((next_state->'mines') || (next_state->'gems')) as cells(cell)
      group by cell having count(*) > 1 or cell is null or cell !~ '^([0-9]|1[0-9]|2[0-4])$'
    )
    or (next_phase <> 'lost' and next_state->>'hit' is not null)
    or (next_phase = 'lost' and not exists (
      select 1 from jsonb_array_elements_text(next_state->'mines') as cells(cell)
      where cell = next_state->>'hit'
    ))
    or (next_phase <> 'cashed' and payout <> 0)
  then raise exception 'Operación no autorizada'; end if;

  if next_phase = 'cashed' then
    if gem_count = 0 or (gem_count % 5 <> 0 and gem_count + mine_count <> 25)
    then raise exception 'El cobro todavía no está disponible.'; end if;
    -- Exact integer calculation of the same standard payout used by minesQuote.
    for i in 0..mine_count - 1 loop
      possible := possible * (25 - i);
      surviving := surviving * (25 - gem_count - i);
    end loop;
    expected_payout := floor(wager * floor(9700 * possible / surviving) / 10000);
    if payout <> expected_payout then raise exception 'Operación no autorizada'; end if;
  end if;

  public_detail := (next_state - 'mines') || jsonb_build_object('mineCount', mine_count);
  if next_phase <> 'playing' then public_detail := next_state || jsonb_build_object('mineCount', mine_count); end if;

  if expected_revision is null then
    if wager not in (50000, 100000, 250000, 500000, 750000, 1000000, 2000000, 5000000, 10000000)
      or next_phase <> 'playing' or gem_count <> 0 or payout <> 0
    then raise exception 'Apuesta no permitida.'; end if;
    if wager > total_cents then raise exception 'No hay fichas suficientes.'; end if;
    insert into public.game_rounds (id, casino_id, player_id, game_id, game_version_id, status, bet_cents, payout_cents, detail)
    values (target_round, target_casino, target_player, target_game, target_version, 'open', wager, 0, public_detail);
    insert into public.player_mines_rounds (round_id, casino_id, player_id, game_id, state)
    values (target_round, target_casino, target_player, target_game, next_state);
    insert into public.ledger_entries (casino_id, player_id, game_round_id, kind, amount_cents)
    values (target_casino, target_player, target_round, 'stake', -wager);
    return total_cents - wager;
  end if;

  previous_gems := jsonb_array_length(current_round.state->'gems');
  if wager is distinct from (current_round.state->>'wagerCents')::bigint
    or (next_state->'mines') is distinct from (current_round.state->'mines')
    or not ((next_state->'gems') @> (current_round.state->'gems'))
    or gem_count not between previous_gems and previous_gems + 1
    or (next_phase = 'playing' and (gem_count <> previous_gems + 1 or gem_count + mine_count = 25))
    or (next_phase = 'lost' and gem_count <> previous_gems)
    or (next_phase = 'cashed' and gem_count <> previous_gems and gem_count + mine_count <> 25)
  then raise exception 'Operación no autorizada'; end if;

  update public.player_mines_rounds set state = next_state, revision = revision + 1
  where round_id = target_round;
  update public.game_rounds
  set status = case when next_phase = 'playing' then 'open' else 'settled' end,
      payout_cents = payout, detail = public_detail
  where id = target_round and casino_id = target_casino and player_id = target_player and game_id = target_game;
  if payout > 0 then
    insert into public.ledger_entries (casino_id, player_id, game_round_id, kind, amount_cents)
    values (target_casino, target_player, target_round, 'win', payout);
  end if;
  return total_cents + payout;
end;
$$;

revoke all on function public.apply_house_mines_round(uuid, uuid, uuid, uuid, uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.apply_house_mines_round(uuid, uuid, uuid, uuid, uuid, integer, jsonb) to service_role;
