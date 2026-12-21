insert into public.games (slug, name, status)
values ('cruce-dorado', 'Cruce Dorado', 'published')
on conflict (slug) do update set name = excluded.name, status = excluded.status;

insert into public.game_versions (game_id, version, published_at)
select id, '1.0.0', statement_timestamp() from public.games where slug = 'cruce-dorado'
on conflict (game_id, version) do update
set published_at = coalesce(public.game_versions.published_at, excluded.published_at);

insert into public.casino_games (casino_id, game_id, enabled)
select c.id, g.id, true from public.casinos c
join public.games g on g.slug = 'cruce-dorado'
where c.slug = 'kairobet'
on conflict (casino_id, game_id) do update set enabled = excluded.enabled;

-- Existing game rounds and ledger are the authoritative state. Each operation holds the player lock.
create or replace function public.apply_house_road_round(
  target_casino uuid, target_player uuid, target_game uuid, target_version uuid,
  target_round uuid, operation text, expected_step integer, wager_cents bigint, risk_level text, roll integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current_round public.game_rounds;
  total_cents bigint;
  next_step integer;
  next_phase text;
  probability integer;
  payout bigint := 0;
  multiplier_bps bigint;
begin
  if operation is null or operation not in ('load', 'start', 'advance', 'collect')
    or not exists (
      select 1 from public.games g
      join public.casino_games cg on cg.game_id = g.id and cg.casino_id = target_casino and cg.enabled
      join public.game_versions v on v.game_id = g.id and v.id = target_version and v.published_at is not null
      where g.id = target_game and g.slug = 'cruce-dorado' and g.status = 'published'
    ) then raise exception 'Este juego no está habilitado en la casa.'; end if;

  perform 1 from public.profiles p join public.casinos c on c.id = p.casino_id
    where p.id = target_player and p.casino_id = target_casino and p.role = 'player'
      and p.verified_at is not null and c.status = 'active' for update of p;
  if not found then raise exception 'Operación no autorizada'; end if;

  select coalesce(sum(amount_cents), 0) into total_cents from public.ledger_entries
    where casino_id = target_casino and player_id = target_player;

  if operation in ('load', 'start') then
    select * into current_round from public.game_rounds
      where casino_id = target_casino and player_id = target_player and game_id = target_game and status = 'open'
      order by created_at desc limit 1 for update;
    if operation = 'load' and current_round.id is null then
      select * into current_round from public.game_rounds
        where casino_id = target_casino and player_id = target_player and game_id = target_game and status = 'settled'
        order by created_at desc limit 1;
    end if;
    if operation = 'start' and current_round.id is null then
      select * into current_round from public.game_rounds
        where id = target_round and casino_id = target_casino and player_id = target_player and game_id = target_game;
      if current_round.id is null then
        if target_round is null or risk_level is null or risk_level not in ('easy', 'medium', 'hard')
          or wager_cents is null or wager_cents not in (50000,100000,250000,500000,750000,1000000,2000000,5000000,10000000)
          then raise exception 'Apuesta no permitida.'; end if;
        if wager_cents > total_cents then raise exception 'No hay fichas suficientes.'; end if;
        insert into public.game_rounds (id, casino_id, player_id, game_id, game_version_id, status, bet_cents, payout_cents, detail)
          values (target_round, target_casino, target_player, target_game, target_version, 'open', wager_cents, 0,
            jsonb_build_object('risk', risk_level, 'step', 0, 'phase', 'playing'))
          returning * into current_round;
        insert into public.ledger_entries (casino_id, player_id, game_round_id, kind, amount_cents)
          values (target_casino, target_player, target_round, 'stake', -wager_cents);
        total_cents := total_cents - wager_cents;
      end if;
    end if;
  else
    select * into current_round from public.game_rounds
      where id = target_round and casino_id = target_casino and player_id = target_player and game_id = target_game for update;
    if current_round.id is null then raise exception 'No hay una ronda activa.'; end if;
    next_step := (current_round.detail->>'step')::integer;
    -- A replay or concurrent request returns the committed round without another draw or credit.
    if current_round.status = 'open' and expected_step = next_step then
      probability := case current_round.detail->>'risk' when 'easy' then 85 when 'medium' then 72 when 'hard' then 60 end;
      if probability is null or next_step not between 0 and 11 then raise exception 'Operación no autorizada'; end if;
      next_phase := 'playing';
      if operation = 'collect' then
        if next_step = 0 then raise exception 'El cobro todavía no está disponible.'; end if;
        next_phase := 'cashed';
      elsif roll is null or roll not between 0 and 99 then
        raise exception 'Operación no autorizada';
      elsif roll >= probability then
        next_phase := 'lost';
      else
        next_step := next_step + 1;
        if next_step = 12 then next_phase := 'cashed'; end if;
      end if;
      if next_phase = 'cashed' then
        multiplier_bps := floor(9700 * power(100::numeric, next_step) / power(probability::numeric, next_step));
        payout := floor(current_round.bet_cents * multiplier_bps::numeric / 10000);
      end if;
      update public.game_rounds set status = case when next_phase = 'playing' then 'open' else 'settled' end,
        payout_cents = payout, detail = current_round.detail || jsonb_build_object('step', next_step, 'phase', next_phase)
        where id = current_round.id returning * into current_round;
      if payout > 0 then
        insert into public.ledger_entries (casino_id, player_id, game_round_id, kind, amount_cents)
          values (target_casino, target_player, current_round.id, 'win', payout);
        total_cents := total_cents + payout;
      end if;
    end if;
  end if;

  return jsonb_build_object('balance', total_cents, 'round',
    case when current_round.id is null then null else
      current_round.detail || jsonb_build_object('id', current_round.id, 'wagerCents', current_round.bet_cents, 'payoutCents', current_round.payout_cents)
    end);
end;
$$;

revoke all on function public.apply_house_road_round(uuid, uuid, uuid, uuid, uuid, text, integer, bigint, text, integer) from public, anon, authenticated;
grant execute on function public.apply_house_road_round(uuid, uuid, uuid, uuid, uuid, text, integer, bigint, text, integer) to service_role;
