-- Stored wallet per player.
--
-- ledger_entries stays the source of truth. player_wallets is a summary that
-- triggers keep in the same transaction as every ledger write, so a spin reads
-- one row instead of walking the player's whole history. Any wallet can be
-- rebuilt from the ledger with recompute_player_wallet, and withdrawals check
-- that both agree before money leaves the house.
--
-- The withdrawable balance depends on the order movements were applied, so
-- each ledger row records that order in wallet_sequence. Existing rows keep the
-- order the wallet has always used (created_at, ledger_position).
--
-- ALTER TABLE takes an exclusive lock on ledger_entries until this migration
-- commits: no chips move while it runs.

alter table public.ledger_entries add column wallet_sequence bigint;

update public.ledger_entries l set wallet_sequence = o.sequence
from (
  select id, row_number() over (partition by casino_id, player_id order by created_at, ledger_position) as sequence
  from public.ledger_entries
) o
where o.id = l.id;

alter table public.ledger_entries
  alter column wallet_sequence set not null,
  add constraint ledger_entries_wallet_sequence_check check (wallet_sequence > 0);
create unique index ledger_wallet_sequence_idx on public.ledger_entries (casino_id, player_id, wallet_sequence);
comment on column public.ledger_entries.wallet_sequence is
  'Order in which the movement was applied to the player''s wallet. Assigned by sequence_ledger_entry.';

create table public.player_wallets (
  casino_id uuid not null,
  player_id uuid not null,
  real_cents bigint not null default 0,
  withdrawable_cents bigint not null default 0,
  welcome_cents bigint not null default 0,
  chip_cents bigint generated always as (real_cents + welcome_cents) stored,
  last_sequence bigint not null default 0,
  applied_sequence bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (casino_id, player_id),
  foreign key (player_id, casino_id) references public.profiles (id, casino_id) on delete cascade,
  constraint player_wallets_real_check check (real_cents >= 0),
  constraint player_wallets_withdrawable_check check (withdrawable_cents between 0 and real_cents),
  constraint player_wallets_welcome_check check (welcome_cents >= 0),
  constraint player_wallets_sequence_check check (applied_sequence between 0 and last_sequence)
);
comment on table public.player_wallets is
  'Summary of ledger_entries per player, written only by ledger triggers. Rebuild with recompute_player_wallet.';
comment on column public.player_wallets.real_cents is 'Sum of movements outside the welcome bonus.';
comment on column public.player_wallets.withdrawable_cents is 'Part of real_cents that can be withdrawn.';
comment on column public.player_wallets.welcome_cents is
  'Sum of welcome bonus movements. A player has at most one grant (welcome_bonus_grants_casino_id_player_id_key).';
comment on column public.player_wallets.chip_cents is 'Every movement of the player: real_cents plus welcome_cents.';
comment on column public.player_wallets.last_sequence is 'Last wallet_sequence handed out to a ledger row.';
comment on column public.player_wallets.applied_sequence is 'Last wallet_sequence included in the balances.';

alter table public.player_wallets enable row level security;
revoke all on public.player_wallets from public, anon, authenticated, service_role;
grant select on public.player_wallets to authenticated, service_role;
-- Same readers as ledger_entries (ledger_entries_select and cashier_ledger_read).
create policy player_wallets_select on public.player_wallets for select to authenticated using (
  (select public.current_role()) = 'superadmin'
  or ((select public.current_role()) = 'casino_admin' and casino_id = (select public.current_casino_id()))
  or player_id = (select auth.uid())
  or (casino_id = (select public.current_casino_id()) and (select public.cashier_can_operate(public.current_casino_id())))
);

-- One movement applied to a wallet. Welcome bonus movements never touch the
-- real or withdrawable balance. Stakes spend restricted chips first: only the
-- part that takes the total below the previous withdrawable balance reduces it.
create function public.next_player_wallet(
  inout real_cents bigint, inout withdrawable_cents bigint, inout welcome_cents bigint,
  entry_kind text, entry_amount bigint, entry_welcome uuid
)
language sql immutable set search_path = '' as $$
  select
    case when entry_welcome is null then real_cents + entry_amount else real_cents end,
    case when entry_welcome is not null then withdrawable_cents
      else greatest(0, least(real_cents + entry_amount, withdrawable_cents
        + case when (entry_kind = 'win' and entry_amount > 0) or entry_kind = 'withdrawal' then entry_amount else 0 end))
    end,
    case when entry_welcome is null then welcome_cents else welcome_cents + entry_amount end;
$$;
revoke all on function public.next_player_wallet(bigint, bigint, bigint, text, bigint, uuid)
  from public, anon, authenticated, service_role;

create function public.recompute_player_wallet(target_casino uuid, target_player uuid)
returns table (real_cents bigint, withdrawable_cents bigint, welcome_cents bigint, last_sequence bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  entry record;
begin
  real_cents := 0;
  withdrawable_cents := 0;
  welcome_cents := 0;
  last_sequence := 0;
  for entry in
    select l.kind, l.amount_cents, l.welcome_bonus_id, l.wallet_sequence from public.ledger_entries l
    where l.casino_id = target_casino and l.player_id = target_player
    order by l.wallet_sequence
  loop
    select n.real_cents, n.withdrawable_cents, n.welcome_cents into real_cents, withdrawable_cents, welcome_cents
    from public.next_player_wallet(real_cents, withdrawable_cents, welcome_cents,
      entry.kind, entry.amount_cents, entry.welcome_bonus_id) n;
    last_sequence := entry.wallet_sequence;
  end loop;
  return next;
end;
$$;
revoke all on function public.recompute_player_wallet(uuid, uuid) from public, anon, authenticated, service_role;

create function public.verify_player_wallet(target_casino uuid, target_player uuid)
returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  stored public.player_wallets;
  fresh record;
begin
  select * into stored from public.player_wallets where casino_id = target_casino and player_id = target_player;
  select * into fresh from public.recompute_player_wallet(target_casino, target_player);
  if (coalesce(stored.real_cents, 0), coalesce(stored.withdrawable_cents, 0), coalesce(stored.welcome_cents, 0))
    is distinct from (fresh.real_cents, fresh.withdrawable_cents, fresh.welcome_cents)
  then
    raise exception 'El saldo guardado no coincide con el historial de fichas.' using
      detail = format('casino %s, jugador %s: guardado %s/%s/%s, historial %s/%s/%s (real/retirable/bono)',
        target_casino, target_player, stored.real_cents, stored.withdrawable_cents, stored.welcome_cents,
        fresh.real_cents, fresh.withdrawable_cents, fresh.welcome_cents);
  end if;
end;
$$;
revoke all on function public.verify_player_wallet(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.verify_player_wallet(uuid, uuid) to service_role;

do $$
declare
  broken bigint;
  sample text;
begin
  create temporary table rebuilt_wallets on commit drop as
  select o.casino_id, o.player_id, r.real_cents, r.withdrawable_cents, r.welcome_cents, r.last_sequence
  from (select distinct casino_id, player_id from public.ledger_entries) o
  cross join lateral public.recompute_player_wallet(o.casino_id, o.player_id) r;

  select count(*), string_agg(player_id::text, ', ') filter (where rank <= 5) into broken, sample
  from (
    select player_id, row_number() over (order by player_id) as rank from rebuilt_wallets
    where real_cents < 0 or welcome_cents < 0
  ) b;
  if broken > 0 then
    raise exception 'Hay % jugadores con saldo negativo en el historial. Revisalos antes de aplicar esta migración: %',
      broken, sample;
  end if;

  insert into public.player_wallets (casino_id, player_id, real_cents, withdrawable_cents, welcome_cents, last_sequence, applied_sequence)
  select casino_id, player_id, real_cents, withdrawable_cents, welcome_cents, last_sequence, last_sequence from rebuilt_wallets;
end;
$$;

-- Hands out the next position under the wallet's row lock, which serializes
-- every movement of one player until the transaction ends. The balances are
-- applied after the insert, once other triggers have tagged the row and an
-- insert that was skipped (on conflict do nothing) can no longer count.
create function public.sequence_ledger_entry()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  loop
    update public.player_wallets set last_sequence = last_sequence + 1
    where casino_id = new.casino_id and player_id = new.player_id
    returning last_sequence into new.wallet_sequence;
    exit when found;
    insert into public.player_wallets (casino_id, player_id) values (new.casino_id, new.player_id)
    on conflict do nothing;
  end loop;
  return new;
end;
$$;
revoke all on function public.sequence_ledger_entry() from public, anon, authenticated, service_role;

-- Applies every row up to this one in wallet_sequence order. A row inserted by
-- another trigger before this one fired is applied here, and skipped when its
-- own trigger fires, so the balance always follows wallet_sequence.
create function public.apply_ledger_entry()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  wallet public.player_wallets;
  entry record;
  real bigint;
  withdrawable bigint;
  welcome bigint;
begin
  -- sequence_ledger_entry already holds this row's lock.
  select * into wallet from public.player_wallets where casino_id = new.casino_id and player_id = new.player_id;
  if new.wallet_sequence <= wallet.applied_sequence then return null; end if;
  real := wallet.real_cents;
  withdrawable := wallet.withdrawable_cents;
  welcome := wallet.welcome_cents;
  for entry in
    select l.kind, l.amount_cents, l.welcome_bonus_id from public.ledger_entries l
    where l.casino_id = new.casino_id and l.player_id = new.player_id
      and l.wallet_sequence > wallet.applied_sequence and l.wallet_sequence <= new.wallet_sequence
    order by l.wallet_sequence
  loop
    select n.real_cents, n.withdrawable_cents, n.welcome_cents into real, withdrawable, welcome
    from public.next_player_wallet(real, withdrawable, welcome, entry.kind, entry.amount_cents, entry.welcome_bonus_id) n;
  end loop;
  update public.player_wallets
  set real_cents = real, withdrawable_cents = withdrawable, welcome_cents = welcome,
    applied_sequence = new.wallet_sequence, updated_at = clock_timestamp()
  where casino_id = new.casino_id and player_id = new.player_id;
  return null;
end;
$$;
revoke all on function public.apply_ledger_entry() from public, anon, authenticated, service_role;

-- A removed movement can change how later stakes were split, so the wallet is
-- rebuilt from what is left. Rejecting a withdrawal is the only removal.
create function public.rebuild_wallets_after_ledger_delete()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owner record;
  fresh record;
begin
  for owner in select distinct casino_id, player_id from removed order by casino_id, player_id loop
    -- Lock before reading, so a concurrent movement is either in the rebuild or waits for it.
    perform 1 from public.player_wallets
    where casino_id = owner.casino_id and player_id = owner.player_id for update;
    select * into fresh from public.recompute_player_wallet(owner.casino_id, owner.player_id);
    update public.player_wallets
    set real_cents = fresh.real_cents, withdrawable_cents = fresh.withdrawable_cents,
      welcome_cents = fresh.welcome_cents, updated_at = clock_timestamp()
    where casino_id = owner.casino_id and player_id = owner.player_id;
  end loop;
  return null;
end;
$$;
revoke all on function public.rebuild_wallets_after_ledger_delete() from public, anon, authenticated, service_role;

create function public.forbid_ledger_rewrite()
returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'El historial de fichas no se modifica: registrá un movimiento nuevo.';
end;
$$;
revoke all on function public.forbid_ledger_rewrite() from public, anon, authenticated, service_role;

create trigger sequence_ledger_entry before insert on public.ledger_entries
  for each row execute function public.sequence_ledger_entry();
create trigger apply_ledger_entry after insert on public.ledger_entries
  for each row execute function public.apply_ledger_entry();
create trigger rebuild_wallets_after_ledger_delete after delete on public.ledger_entries
  referencing old table as removed for each statement execute function public.rebuild_wallets_after_ledger_delete();
create trigger forbid_ledger_update before update on public.ledger_entries
  for each statement execute function public.forbid_ledger_rewrite();
create trigger forbid_ledger_truncate before truncate on public.ledger_entries
  for each statement execute function public.forbid_ledger_rewrite();

-- Readers. They keep their signatures and permissions.

-- Chips a player can play with. Welcome chips count while the grant is active
-- and has not expired. Arithmetic only: callers read the rows they may see.
create function public.wallet_total_cents(
  real_cents bigint, welcome_cents bigint, grant_status text, grant_expires_at timestamptz
)
returns bigint
language sql stable set search_path = '' as $$
  select coalesce(real_cents, 0)
    + case when grant_status = 'active' and grant_expires_at > now() then coalesce(welcome_cents, 0) else 0 end;
$$;
revoke all on function public.wallet_total_cents(bigint, bigint, text, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.wallet_total_cents(bigint, bigint, text, timestamptz) to authenticated, service_role;

create or replace function public.read_player_wallet(target_casino uuid, target_player uuid)
returns table(total_cents bigint, withdrawable_cents bigint)
language plpgsql stable set search_path = '' as $$
begin
  if current_user <> 'service_role' then
    if not (public.can_operate_house(target_casino) or coalesce(
      target_player=auth.uid() and target_casino=public.current_casino_id(),false)) then return; end if;
  end if;
  select public.wallet_total_cents(w.real_cents, w.welcome_cents, g.status, g.expires_at), w.withdrawable_cents
  into total_cents, withdrawable_cents
  from public.player_wallets w
  left join public.welcome_bonus_grants g on g.casino_id = w.casino_id and g.player_id = w.player_id
  where w.casino_id = target_casino and w.player_id = target_player;
  total_cents := coalesce(total_cents, 0);
  withdrawable_cents := coalesce(withdrawable_cents, 0);
  return next;
end;
$$;

-- Checks access once and joins the stored wallets, instead of one
-- read_player_wallet call (and one permission check) per player.
create or replace function public.house_player_directory(target_casino uuid)
returns table (
  id uuid, display_name text, identity_number text, identity_details jsonb,
  verification_decision text, verification_reason text, verification_submitted_at timestamptz,
  created_at timestamptz, verified_at timestamptz, last_sign_in_at timestamptz,
  balance_cents bigint, withdrawable_cents bigint
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name, p.identity_number, p.identity_details,
    p.verification_decision, p.verification_reason, p.verification_submitted_at,
    p.created_at, p.verified_at, u.last_sign_in_at,
    public.wallet_total_cents(w.real_cents, w.welcome_cents, g.status, g.expires_at),
    coalesce(w.withdrawable_cents, 0)
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.player_wallets w on w.casino_id = p.casino_id and w.player_id = p.id
  left join public.welcome_bonus_grants g on g.casino_id = p.casino_id and g.player_id = p.id
  where (select public.can_operate_house(target_casino)) and p.casino_id = target_casino and p.role = 'player'
  order by p.created_at desc, p.id desc;
$$;

create or replace function public.player_chip_balance()
returns bigint
language sql stable set search_path = '' as $$
  select coalesce((select w.chip_cents from public.player_wallets w
    where w.player_id = auth.uid() and w.casino_id = public.current_casino_id()), 0)::bigint;
$$;

-- Games, welcome bonus and withdrawals: same logic, reading the stored wallet
-- instead of summing the ledger.

create or replace function public.settle_house_slot(target_casino uuid, target_player uuid, target_game uuid, target_version uuid, target_round uuid, stake_cents bigint, payout_cents bigint, expected_free integer, expected_pending bigint, next_free integer, next_feature_bet bigint, next_feature_rtp integer, next_pending bigint, round_detail jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  state public.player_slot_states;
  stored jsonb;
  total_cents bigint;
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

  total_cents := coalesce((select w.chip_cents from public.player_wallets w where w.casino_id = target_casino and w.player_id = target_player), 0);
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
$function$;

create or replace function public.apply_house_mines_round(target_casino uuid, target_player uuid, target_game uuid, target_version uuid, target_round uuid, expected_revision integer, next_state jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  total_cents := coalesce((select w.chip_cents from public.player_wallets w where w.casino_id = target_casino and w.player_id = target_player), 0);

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
$function$;

create or replace function public.apply_house_road_round(target_casino uuid, target_player uuid, target_game uuid, target_version uuid, target_round uuid, operation text, expected_step integer, wager_cents bigint, risk_level text, roll integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  current_round public.game_rounds;
  total_cents bigint;
  next_step integer;
  next_phase text;
  probability integer;
  payout bigint := 0;
  multiplier_bps bigint;
begin
  if operation is null or operation not in ('load', 'start', 'start_advance', 'advance', 'collect')
    or not exists (
      select 1 from public.games g
      join public.casino_games cg on cg.game_id = g.id and cg.casino_id = target_casino and cg.enabled
      join public.game_versions v on v.game_id = g.id and v.id = target_version and v.published_at is not null
      where g.id = target_game and g.slug in ('cruce-dorado', 'chicken-road-2') and g.status = 'published'
    ) then raise exception 'Este juego no está habilitado en la casa.'; end if;

  perform 1 from public.profiles p join public.casinos c on c.id = p.casino_id
    where p.id = target_player and p.casino_id = target_casino and p.role = 'player'
      and p.verified_at is not null and c.status = 'active' for update of p;
  if not found then raise exception 'Operación no autorizada'; end if;

  total_cents := coalesce((select w.chip_cents from public.player_wallets w where w.casino_id = target_casino and w.player_id = target_player), 0);

  if operation in ('load', 'start', 'start_advance') then
    select * into current_round from public.game_rounds
      where casino_id = target_casino and player_id = target_player and game_id = target_game and status = 'open'
      order by created_at desc limit 1 for update;
    if operation = 'load' and current_round.id is null then
      select * into current_round from public.game_rounds
        where casino_id = target_casino and player_id = target_player and game_id = target_game and status = 'settled'
        order by created_at desc limit 1;
    end if;
    if operation in ('start', 'start_advance') and current_round.id is null then
      select * into current_round from public.game_rounds
        where id = target_round and casino_id = target_casino and player_id = target_player and game_id = target_game;
      if current_round.id is null then
        if target_round is null or risk_level is null or risk_level not in ('easy', 'medium', 'hard')
          or wager_cents is null or wager_cents not in (50000,100000,250000,500000,750000,1000000,2000000,5000000,10000000)
          then raise exception 'Apuesta no permitida.'; end if;
        if wager_cents > total_cents then raise exception 'No hay fichas suficientes.'; end if;
        next_step := 0;
        next_phase := 'playing';
        probability := case risk_level when 'easy' then 85 when 'medium' then 72 when 'hard' then 55 end;
        if operation = 'start_advance' then
          if roll is null or roll not between 0 and 99 then raise exception 'Operación no autorizada'; end if;
          if roll >= probability then next_phase := 'lost'; else next_step := 1; end if;
        end if;
        insert into public.game_rounds (id, casino_id, player_id, game_id, game_version_id, status, bet_cents, payout_cents, detail)
          values (target_round, target_casino, target_player, target_game, target_version,
            case when next_phase = 'lost' then 'settled' else 'open' end, wager_cents, 0,
            jsonb_build_object('risk', risk_level, 'step', next_step, 'phase', next_phase,
              'rtpBps', case when risk_level = 'hard' then 9600 else 9700 end, 'safePercent', probability))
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
      probability := coalesce((current_round.detail->>'safePercent')::integer,
        case current_round.detail->>'risk' when 'easy' then 85 when 'medium' then 72 when 'hard' then 60 end);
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
        multiplier_bps := floor(coalesce((current_round.detail->>'rtpBps')::integer, 9700) * power(100::numeric, next_step) / power(probability::numeric, next_step));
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
$function$;

create or replace function public.reveal_jokers_cash_jackpot(target_casino uuid, target_player uuid, target_game uuid, target_round uuid, target_cell integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  total_cents := coalesce((select w.chip_cents from public.player_wallets w where w.casino_id = target_casino and w.player_id = target_player), 0);
  return jsonb_build_object('balanceCents', total_cents, 'jackpot', jsonb_build_object(
    'id', target_round, 'betCents', jackpot.bet_cents, 'revealed', jackpot.revealed,
    'winnerMultiplier', jackpot.winner_multiplier
  ));
end;
$function$;

create or replace function public.settle_house_dice(target_casino uuid, target_player uuid, target_game uuid, target_version uuid, target_round uuid, wager_cents bigint, prediction text, first_die integer, second_die integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  total_cents := coalesce((select w.chip_cents from public.player_wallets w where w.casino_id = target_casino and w.player_id = target_player), 0);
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
$function$;

create or replace function public.tag_welcome_game_round()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  promotion public.welcome_bonus_grants;
  promo_balance bigint;
  real_balance bigint;
begin
  if new.bet_cents = 0 then
    if new.detail->>'sourceRoundId' is not null then
      select welcome_bonus_id into new.welcome_bonus_id from public.game_rounds
        where id::text=new.detail->>'sourceRoundId' and casino_id=new.casino_id and player_id=new.player_id and game_id=new.game_id;
    else
      select welcome_bonus_id into new.welcome_bonus_id from public.game_rounds
        where casino_id=new.casino_id and player_id=new.player_id and game_id=new.game_id and bet_cents>0
        order by created_at desc, id desc limit 1;
    end if;
    return new;
  end if;
  select * into promotion from public.welcome_bonus_grants
    where casino_id=new.casino_id and player_id=new.player_id and status='active'
      and expires_at > clock_timestamp() and played_cents < target_cents for update;
  if found then
    -- One grant per player (welcome_bonus_grants_casino_id_player_id_key): its balance is the wallet's welcome part.
    promo_balance := coalesce((select w.welcome_cents from public.player_wallets w
      where w.casino_id=promotion.casino_id and w.player_id=promotion.player_id),0);
    if promo_balance >= new.bet_cents then
      new.welcome_bonus_id := promotion.id;
      return new;
    end if;
  end if;
  real_balance := coalesce((select w.real_cents from public.player_wallets w
    where w.casino_id=new.casino_id and w.player_id=new.player_id),0);
  if real_balance < new.bet_cents then raise exception 'No hay fichas suficientes.'; end if;
  return new;
end;
$function$;

create or replace function public.reconcile_welcome_bonus(target_casino uuid, target_player uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  promotion public.welcome_bonus_grants;
  promo_balance bigint;
  wagered bigint;
  credit bigint;
  treasury numeric;
  pending boolean;
  final_status text;
begin
  perform 1 from public.profiles where id=target_player and casino_id=target_casino and role='player' for update;
  if not found then return; end if;
  select * into promotion from public.welcome_bonus_grants
    where casino_id=target_casino and player_id=target_player and status in ('active','ready') for update;
  if not found then return; end if;
  -- One grant per player (welcome_bonus_grants_casino_id_player_id_key): its balance is the wallet's welcome part.
  promo_balance := coalesce((select w.welcome_cents from public.player_wallets w
    where w.casino_id=promotion.casino_id and w.player_id=promotion.player_id),0);
  select coalesce(sum(r.bet_cents),0) into wagered from public.game_rounds r
    where r.welcome_bonus_id=promotion.id and r.status='settled' and r.settled_at <= promotion.expires_at
      and (promotion.max_wager_cents is null or r.bet_cents <= promotion.max_wager_cents);
  update public.welcome_bonus_grants set played_cents=wagered where id=promotion.id;

  select exists(select 1 from public.game_rounds where welcome_bonus_id=promotion.id and status='open')
    or exists (
      select 1 from public.player_slot_states s
      join lateral (
        select r.welcome_bonus_id from public.game_rounds r
        where r.casino_id=s.casino_id and r.player_id=s.player_id and r.game_id=s.game_id and r.bet_cents>0
        order by r.created_at desc,r.id desc limit 1
      ) origin on origin.welcome_bonus_id=promotion.id
      where s.casino_id=target_casino and s.player_id=target_player and (s.free_spins>0 or s.pending_bonus_cents is not null)
    )
    or exists (
      select 1 from public.jokers_cash_jackpots j join public.game_rounds r on r.id=j.source_round_id
      where r.welcome_bonus_id=promotion.id and j.winner_multiplier is null
    ) into pending;

  if promotion.status='ready' then
    final_status := 'completed';
  elsif clock_timestamp() >= promotion.expires_at then
    final_status := 'expired';
  elsif pending then
    return;
  elsif wagered >= promotion.target_cents then
    final_status := 'completed';
  elsif promo_balance <= 0 then
    final_status := 'exhausted';
  else return; end if;

  credit := case when final_status='completed' then least(greatest(promo_balance,0),promotion.max_credit_cents) else 0 end;
  if credit>0 then
    perform 1 from public.casinos where id=target_casino for no key update;
    select coalesce(sum(amount_cents),0) into treasury from public.house_chip_entries where casino_id=target_casino;
    if treasury<credit then
      update public.welcome_bonus_grants set status='ready' where id=promotion.id;
      return;
    end if;
  end if;
  if promo_balance>0 then
    insert into public.ledger_entries(casino_id,player_id,kind,amount_cents,welcome_bonus_id)
      values(target_casino,target_player,'adjustment',-promo_balance,promotion.id);
  end if;
  if credit>0 then
    insert into public.ledger_entries(casino_id,player_id,kind,amount_cents,adjustment_ref)
      values(target_casino,target_player,'adjustment',credit,promotion.id);
  end if;
  update public.welcome_bonus_grants set status=final_status,credited_cents=credit,ended_at=clock_timestamp() where id=promotion.id;
end;
$function$;

create or replace function public.refresh_welcome_wallet(target_casino uuid, target_player uuid)
 RETURNS TABLE(total_cents bigint, withdrawable_cents bigint, welcome_bonus jsonb)
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  perform public.reconcile_welcome_bonus(target_casino,target_player);
  return query select w.total_cents,w.withdrawable_cents,(
    select to_jsonb(g) || jsonb_build_object('balance_cents',(
      select coalesce((select w.welcome_cents from public.player_wallets w
        where w.casino_id=g.casino_id and w.player_id=g.player_id),0)))
    from public.welcome_bonus_grants g where g.casino_id=target_casino and g.player_id=target_player
  ) from public.read_player_wallet(target_casino,target_player) w;
end;
$function$;

create or replace function public.place_player_withdrawal(target_casino uuid, target_player uuid, target_id uuid, requested_amount bigint, payout text, payout_method text, holder text, bank text, account_number text, payout_identity text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  available bigint;
  cleaned text := trim(regexp_replace(coalesce(payout, ''), '\s+', ' ', 'g'));
  cleaned_holder text := trim(regexp_replace(coalesce(holder, ''), '\s+', ' ', 'g'));
  cleaned_bank text := trim(regexp_replace(coalesce(bank, ''), '\s+', ' ', 'g'));
  cleaned_account text := regexp_replace(coalesce(account_number, ''), '\s+', '', 'g');
  cleaned_identity text := regexp_replace(coalesce(payout_identity, ''), '\s+', '', 'g');
begin
  if target_id is null or requested_amount is null or requested_amount not between 1 and 100000000
    or length(cleaned) not between 4 and 240
    or payout_method not in ('alias', 'bank')
    or (payout_method = 'alias' and not (
      cleaned_identity ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and length(cleaned_identity) <= 80
      or cleaned_identity ~ '^\+?[0-9][0-9-]{3,19}$'
    ))
    or (payout_method = 'bank' and not (
      length(cleaned_holder) between 2 and 80
      and length(cleaned_bank) between 2 and 60
      and cleaned_account ~ '^[0-9-]{4,30}$'
      and cleaned_identity ~ '^[0-9]{4,12}$'
    ))
    or not exists (
      select 1 from public.profiles p
      join public.casinos c on c.id = p.casino_id
      where p.id = target_player and p.casino_id = target_casino and p.role = 'player'
        and p.verified_at is not null and c.status = 'active'
    )
  then raise exception 'Operation not authorized'; end if;

  if exists (select 1 from public.withdrawal_requests where id = target_id) then
    if exists (
      select 1 from public.withdrawal_requests
      where id = target_id and casino_id = target_casino and player_id = target_player
        and requested_cents = requested_amount and destination = cleaned
    ) then return; end if;
    raise exception 'Operation not authorized';
  end if;

  if exists (
    select 1 from public.withdrawal_requests
    where casino_id = target_casino and player_id = target_player and status in ('pending', 'reviewing')
  ) then raise exception 'Open withdrawal'; end if;

  available := coalesce((select w.withdrawable_cents from public.player_wallets w where w.casino_id = target_casino and w.player_id = target_player), 0);

  if requested_amount > available then raise exception 'Withdrawal exceeds balance'; end if;

  insert into public.withdrawal_requests (
    id, casino_id, player_id, requested_cents, destination, payout_method, holder_name, bank_name, account_number, payout_identity
  ) values (
    target_id, target_casino, target_player, requested_amount, cleaned, payout_method,
    case when payout_method = 'bank' then cleaned_holder else '' end,
    case when payout_method = 'bank' then cleaned_bank else '' end,
    case when payout_method = 'bank' then cleaned_account else '' end,
    cleaned_identity
  );

  insert into public.ledger_entries (casino_id, player_id, kind, amount_cents, adjustment_actor, adjustment_ref)
  values (target_casino, target_player, 'withdrawal', -requested_amount, target_player, target_id);
end;
$function$;

create or replace function public.submit_player_withdrawal(target_casino uuid, target_player uuid, target_id uuid, requested_amount bigint, payout text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  available bigint;
  cleaned text := trim(regexp_replace(coalesce(payout, ''), '\s+', ' ', 'g'));
begin
  if target_id is null or requested_amount is null or requested_amount not between 1 and 100000000
    or length(cleaned) not between 4 and 120
    or not exists (
      select 1 from public.profiles p
      join public.casinos c on c.id = p.casino_id
      where p.id = target_player and p.casino_id = target_casino and p.role = 'player'
        and p.verified_at is not null and c.status = 'active'
    )
  then raise exception 'Operation not authorized'; end if;

  if exists (select 1 from public.withdrawal_requests where id = target_id) then
    if exists (
      select 1 from public.withdrawal_requests
      where id = target_id and casino_id = target_casino and player_id = target_player
        and requested_cents = requested_amount and destination = cleaned
    ) then return; end if;
    raise exception 'Operation not authorized';
  end if;

  if exists (
    select 1 from public.withdrawal_requests
    where casino_id = target_casino and player_id = target_player and status in ('pending', 'reviewing')
  ) then raise exception 'Open withdrawal'; end if;

  available := coalesce((select w.withdrawable_cents from public.player_wallets w where w.casino_id = target_casino and w.player_id = target_player), 0);

  if requested_amount > available then raise exception 'Withdrawal exceeds balance'; end if;

  insert into public.withdrawal_requests (id, casino_id, player_id, requested_cents, destination)
  values (target_id, target_casino, target_player, requested_amount, cleaned);
end;
$function$;

create or replace function public.review_player_withdrawal(target_casino uuid, target_id uuid, actor_id uuid, decision text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  request public.withdrawal_requests;
  available bigint;
begin
  if decision is null or decision not in ('pending', 'reviewing', 'accepted', 'rejected') or not (exists (
    select 1 from public.profiles p
    join public.casinos c on c.id = target_casino and c.status = 'active'
    where p.id = actor_id and (p.role = 'superadmin' or (p.role = 'casino_admin' and p.casino_id = c.id))
  ) or public.active_internal_cashier(target_casino, actor_id)) then raise exception 'Operation not authorized'; end if;

  select * into request from public.withdrawal_requests
  where id = target_id and casino_id = target_casino for update;
  if not found then raise exception 'Operation not authorized'; end if;
  if request.status = 'accepted' then
    if decision = 'accepted' then return; end if;
    raise exception 'Withdrawal already paid';
  end if;
  if request.status = 'rejected' then
    if decision = 'rejected' then return; end if;
    raise exception 'Withdrawal already rejected';
  end if;

  if decision = 'rejected' then
    delete from public.ledger_entries
    where adjustment_ref = request.id and casino_id = request.casino_id and player_id = request.player_id
      and kind = 'withdrawal' and amount_cents = -request.requested_cents;
  end if;
  if decision = 'accepted' then
    perform public.verify_player_wallet(request.casino_id, request.player_id);
  end if;

  if decision = 'accepted' and not exists (
    select 1 from public.ledger_entries
    where adjustment_ref = request.id and casino_id = request.casino_id and player_id = request.player_id
      and kind = 'withdrawal' and amount_cents = -request.requested_cents
  ) then
    available := coalesce((select w.withdrawable_cents from public.player_wallets w
      where w.casino_id = request.casino_id and w.player_id = request.player_id), 0);
    if request.requested_cents > available then raise exception 'Withdrawal exceeds balance'; end if;
    insert into public.ledger_entries (casino_id, player_id, kind, amount_cents, adjustment_actor, adjustment_ref)
    values (request.casino_id, request.player_id, 'withdrawal', -request.requested_cents, actor_id, request.id);
  end if;

  update public.withdrawal_requests
  set status = decision, claimed_by = actor_id, reviewed_at = now()
  where id = request.id;
end;
$function$;

create or replace function public.validate_withdrawal_balance()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  available bigint;
begin
  perform public.verify_player_wallet(new.casino_id, new.player_id);
  select withdrawable_cents into available
  from public.read_player_wallet(new.casino_id, new.player_id);
  if available is null or new.requested_cents > available then
    raise sqlstate 'PT409' using message = 'Saldo retirable insuficiente';
  end if;
  return new;
end;
$function$;
