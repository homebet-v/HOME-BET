create function public.house_player_movements_page(
  target_casino uuid, target_player uuid,
  before_date timestamptz default null, before_position bigint default null, before_id uuid default null
)
returns table (
  id uuid, created_at timestamptz, kind text, game_name text, round_type text, roulette_spot text,
  balance_before_cents text, stake_cents text, balance_after_stake_cents text,
  prize_cents text, net_cents text, balance_after_cents text, sort_position text, has_more boolean
)
language sql stable security definer set search_path = '' as $$
  with authorized as materialized (
    select p.id from public.profiles p
    where public.can_operate_house(target_casino)
      and p.casino_id = target_casino and p.id = target_player and p.role = 'player'
      and (before_date is null or (before_position is not null and before_id is not null))
  ), older_rounds as materialized (
    select r.id, r.created_at
    from public.game_rounds r
    where r.casino_id = target_casino and r.player_id = (select id from authorized)
      and r.status = 'settled' and (before_date is null or r.created_at < before_date)
    order by r.created_at desc
    fetch first 26 rows with ties
  ), round_keys as (
    select r.id, r.created_at, coalesce((
      select min(l.ledger_position) from public.ledger_entries l
      where l.casino_id = target_casino and l.player_id = target_player and l.game_round_id = r.id
        and l.kind in ('stake', 'win')
    ), 0) as position, true as is_round
    from (
      select id, created_at from older_rounds
      union all
      select r.id, r.created_at from public.game_rounds r
      where r.casino_id = target_casino and r.player_id = (select id from authorized)
        and r.status = 'settled' and r.created_at = before_date
    ) r
  ), round_candidates as materialized (
    select * from round_keys
    where before_date is null or (created_at, position, id) < (before_date, before_position, before_id)
    order by created_at desc, position desc, id desc
    limit 26
  ), round_boundary as materialized (
    select created_at, position from round_candidates
    order by created_at desc, position desc, id desc offset 25 limit 1
  ), ledger_keys as (
    select l.id, l.created_at, l.ledger_position as position, false as is_round
    from public.ledger_entries l
    where l.casino_id = target_casino and l.player_id = (select id from authorized)
      and (before_date is null or (l.created_at, l.ledger_position, l.id) < (before_date, before_position, before_id))
      and (l.created_at, l.ledger_position) >= (
        coalesce((select created_at from round_boundary), '-infinity'::timestamptz),
        coalesce((select position from round_boundary), 0)
      )
      and not exists (
        select 1 from public.game_rounds r
        where l.kind in ('stake', 'win') and r.id = l.game_round_id
          and r.casino_id = l.casino_id and r.player_id = l.player_id and r.status = 'settled'
      )
    order by l.created_at desc, l.ledger_position desc
    limit 26
  ), candidates as materialized (
    select * from (
      select * from round_candidates
      union all
      select * from ledger_keys
    ) keys
    order by created_at desc, position desc, id desc
    limit 26
  ), page as materialized (
    select * from candidates order by created_at desc, position desc, id desc limit 25
  ), page_rounds as materialized (
    select p.id, p.created_at, p.position, r.game_id, r.detail, r.bet_cents, r.payout_cents,
      case when r.detail->>'balanceCents' ~ '^-?[0-9]+$' then (r.detail->>'balanceCents')::numeric end as snapshot
    from page p
    join public.game_rounds r on p.is_round and r.id = p.id
  ), page_entries as materialized (
    select l.id, l.game_round_id, l.created_at, l.ledger_position, l.kind, l.amount_cents, l.deposit_id
    from page p
    join public.ledger_entries l on l.id = p.id and not p.is_round
      and l.casino_id = target_casino and l.player_id = target_player
    union all
    select l.id, l.game_round_id, l.created_at, l.ledger_position, l.kind, l.amount_cents, l.deposit_id
    from page_rounds p
    join public.ledger_entries l on l.game_round_id = p.id and p.snapshot is null
      and l.casino_id = target_casino and l.player_id = target_player and l.kind in ('stake', 'win')
  ), bounds as materialized (
    select
      (select created_at from page_entries order by created_at, ledger_position limit 1) as first_at,
      (select ledger_position from page_entries order by created_at, ledger_position limit 1) as first_position,
      (select created_at from page_entries order by created_at desc, ledger_position desc limit 1) as last_at,
      (select ledger_position from page_entries order by created_at desc, ledger_position desc limit 1) as last_position
  ), opening_balance as (
    select coalesce(sum(l.amount_cents), 0) as amount
    from bounds b
    join public.ledger_entries l on l.casino_id = target_casino and l.player_id = target_player
      and (l.created_at, l.ledger_position) < (b.first_at, b.first_position)
  ), balances as materialized (
    select l.id, o.amount + sum(l.amount_cents) over (
      order by l.created_at, l.ledger_position rows unbounded preceding
    ) as balance_after
    from bounds b
    cross join opening_balance o
    join public.ledger_entries l on l.casino_id = target_casino and l.player_id = target_player
      and (l.created_at, l.ledger_position) >= (b.first_at, b.first_position)
      and (l.created_at, l.ledger_position) <= (b.last_at, b.last_position)
  ), round_ledger as (
    select p.id,
      (array_agg(b.balance_after - l.amount_cents order by l.created_at, l.ledger_position))[1] as balance_before,
      (array_agg(b.balance_after order by l.created_at desc, l.ledger_position desc))[1] as balance_after,
      coalesce(-sum(l.amount_cents) filter (where l.kind = 'stake'), 0) as stake,
      coalesce(sum(l.amount_cents) filter (where l.kind = 'win'), 0) as prize
    from page_rounds p
    join page_entries l on p.snapshot is null and l.game_round_id = p.id and l.kind in ('stake', 'win')
    join balances b on b.id = l.id
    group by p.id
  ), round_info as (
    select r.id, r.created_at, r.position, g.name, l.balance_before, l.balance_after,
      r.snapshot, r.bet_cents, r.payout_cents, l.stake, l.prize,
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
    from page_rounds r
    join public.games g on g.id = r.game_id
    left join round_ledger l on l.id = r.id
  ), settled_rounds as (
    select r.id, r.created_at, r.name, r.position, r.round_type, r.roulette_spot,
      coalesce(r.snapshot + r.bet_cents - r.payout_cents, r.balance_before) as balance_before,
      case when r.snapshot is not null then r.bet_cents else r.stake end as stake,
      case when r.snapshot is not null then r.payout_cents else r.prize end as prize,
      coalesce(r.snapshot, r.balance_after) as balance_after
    from round_info r
  ), movements as (
    select r.id, r.created_at, r.position, 'round'::text as kind, r.name, r.round_type, r.roulette_spot,
      r.balance_before, r.stake, r.balance_before - r.stake as balance_after_stake,
      r.prize, r.prize - r.stake as net, r.balance_after
    from settled_rounds r
    union all
    select l.id, l.created_at, l.ledger_position,
      case when l.kind = 'adjustment' and l.deposit_id is not null then 'deposit' else l.kind end,
      null, null, null, b.balance_after - l.amount_cents,
      case when l.kind = 'stake' then -l.amount_cents end,
      case when l.kind = 'stake' then b.balance_after end,
      case when l.kind = 'win' then l.amount_cents end,
      l.amount_cents, b.balance_after
    from page p
    join page_entries l on not p.is_round and l.id = p.id
    join balances b on b.id = l.id
  )
  select m.id, m.created_at, m.kind, m.name, m.round_type, m.roulette_spot,
    m.balance_before::text, m.stake::text, m.balance_after_stake::text, m.prize::text,
    m.net::text, m.balance_after::text, m.position::text,
    exists (select 1 from candidates offset 25)
  from movements m
  order by m.created_at desc, m.position desc, m.id desc;
$$;
revoke all on function public.house_player_movements_page(uuid, uuid, timestamptz, bigint, uuid)
  from public, anon, authenticated;
grant execute on function public.house_player_movements_page(uuid, uuid, timestamptz, bigint, uuid)
  to authenticated;
