create index game_rounds_player_history_idx
  on public.game_rounds (casino_id, player_id, created_at desc, id desc)
  where status = 'settled';

create function public.house_player_movements(target_casino uuid, target_player uuid)
returns table (
  id uuid, created_at timestamptz, kind text, game_name text, round_type text, roulette_spot text,
  balance_before_cents text, stake_cents text, balance_after_stake_cents text,
  prize_cents text, net_cents text, balance_after_cents text
)
language sql stable security definer set search_path = '' as $$
  -- Scope all rows before reading catalog names, including retired games.
  with authorized as materialized (
    select p.id
    from public.profiles p
    where public.can_manage_house(target_casino)
      and p.casino_id = target_casino and p.id = target_player and p.role = 'player'
  ), recent_rounds as materialized (
    select r.*
    from public.game_rounds r join authorized a on a.id = r.player_id
    where r.casino_id = target_casino and r.status = 'settled'
    order by r.created_at desc, r.id desc
    limit 50
  ), ledger as materialized (
    select l.id, l.kind, l.amount_cents, l.deposit_id, l.game_round_id, l.created_at, l.ledger_position,
      sum(l.amount_cents) over (order by l.created_at, l.ledger_position rows unbounded preceding) as balance_after
    from public.ledger_entries l join authorized a on a.id = l.player_id
    where l.casino_id = target_casino
  ), round_ledger as (
    select l.game_round_id,
      (array_agg(l.balance_after - l.amount_cents order by l.created_at, l.ledger_position))[1] as balance_before,
      (array_agg(l.balance_after order by l.created_at desc, l.ledger_position desc))[1] as balance_after,
      min(l.ledger_position) as ledger_position,
      coalesce(-sum(l.amount_cents) filter (where l.kind = 'stake'), 0) as stake,
      coalesce(sum(l.amount_cents) filter (where l.kind = 'win'), 0) as prize
    from ledger l join recent_rounds r on r.id = l.game_round_id
    where l.kind in ('stake', 'win')
    group by l.game_round_id
  ), round_info as (
    select r.id, r.created_at, g.name, l.ledger_position, l.balance_before, l.balance_after,
      case when r.detail->>'balanceCents' ~ '^-?[0-9]+$' then (r.detail->>'balanceCents')::numeric end as snapshot,
      r.bet_cents, r.payout_cents, l.stake, l.prize,
      case
        when r.detail #>> '{lastRound,number}' is not null then 'roulette'
        when r.detail #>> '{lastRound,isFree}' = 'true' then 'free-spin'
        when r.detail #>> '{lastRound,kind}' = 'bonus' and r.bet_cents = 0 then 'bonus-payout'
        when r.detail #>> '{lastRound,kind}' = 'bonus' then 'opens-bonus'
        when r.detail #>> '{lastRound,kind}' = 'free-spins' then 'opens-free-spins'
        when r.detail #>> '{lastRound,isFree}' = 'false' then 'slot'
      end as round_type,
      case when jsonb_typeof(r.detail #> '{lastRound,bets}') = 'array' then
        case jsonb_array_length(r.detail #> '{lastRound,bets}')
          when 0 then null
          when 1 then r.detail #>> '{lastRound,bets,0,spotId}'
          else 'multiple'
        end
      end as roulette_spot
    from recent_rounds r
    join public.games g on g.id = r.game_id
    left join round_ledger l on l.game_round_id = r.id
  ), settled_rounds as (
    select r.id, r.created_at, r.name, r.ledger_position, r.round_type, r.roulette_spot,
      coalesce(r.snapshot + r.bet_cents - r.payout_cents, r.balance_before) as balance_before,
      case when r.snapshot is not null then r.bet_cents else r.stake end as stake,
      case when r.snapshot is not null then r.payout_cents else r.prize end as prize,
      coalesce(r.snapshot, r.balance_after) as balance_after
    from round_info r
  ), movements as (
    select r.id, r.created_at, r.ledger_position, 'round'::text as kind, r.name, r.round_type, r.roulette_spot,
      r.balance_before, r.stake, r.balance_before - r.stake as balance_after_stake,
      r.prize, r.prize - r.stake as net, r.balance_after
    from settled_rounds r

    union all

    select l.id, l.created_at, l.ledger_position,
      case when l.kind = 'adjustment' and l.deposit_id is not null then 'deposit' else l.kind end,
      null, null, null, l.balance_after - l.amount_cents,
      case when l.kind = 'stake' then -l.amount_cents end,
      case when l.kind = 'stake' then l.balance_after end,
      case when l.kind = 'win' then l.amount_cents end,
      l.amount_cents, l.balance_after
    from ledger l
    where not exists (
      select 1 from public.game_rounds r
      where l.kind in ('stake', 'win') and r.id = l.game_round_id
        and r.casino_id = target_casino and r.player_id = target_player and r.status = 'settled'
    )
  )
  select m.id, m.created_at, m.kind, m.name, m.round_type, m.roulette_spot,
    m.balance_before::text, m.stake::text, m.balance_after_stake::text, m.prize::text, m.net::text, m.balance_after::text
  from movements m
  order by m.created_at desc, m.ledger_position desc nulls last, m.id desc
  limit 50;
$$;

revoke all on function public.house_player_movements(uuid, uuid) from public, anon;
grant execute on function public.house_player_movements(uuid, uuid) to authenticated;
