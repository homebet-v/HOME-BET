-- Range scans for the monthly results card, including rounds created before
-- the settled-at column was added.
create index house_monthly_settled_rounds on public.game_rounds (casino_id, coalesce(settled_at, created_at))
  where status = 'settled';
create index house_monthly_paid_withdrawals on public.withdrawal_requests (casino_id, reviewed_at)
  where status = 'accepted';
create index house_monthly_credited_bonuses on public.deposit_requests (casino_id, reviewed_at)
  where status = 'accepted' and bonus_cents > 0;

create function public.house_monthly_results(target_casino uuid)
returns table (
  month_start timestamptz,
  game_net_cents text,
  paid_withdrawal_cents text,
  deposit_bonus_cents text
)
language sql stable security invoker set search_path = '' as $$
  with local_month as (
    select date_trunc('month', now() at time zone 'America/Asuncion') as first_day
  ),
  bounds as (
    select first_day at time zone 'America/Asuncion' as starts_at,
      (first_day + interval '1 month') at time zone 'America/Asuncion' as ends_at
    from local_month
    where public.can_manage_house(target_casino)
  )
  select b.starts_at,
    (
      select coalesce(-sum(l.amount_cents), 0)::text
      from public.game_rounds r
      join public.ledger_entries l on l.game_round_id = r.id
        and l.casino_id = r.casino_id and l.player_id = r.player_id
      where r.casino_id = target_casino and r.status = 'settled'
        and coalesce(r.settled_at, r.created_at) >= b.starts_at
        and coalesce(r.settled_at, r.created_at) < b.ends_at
        and l.kind in ('stake', 'win')
    ),
    (
      select coalesce(sum(w.requested_cents), 0)::text
      from public.withdrawal_requests w
      where w.casino_id = target_casino and w.status = 'accepted'
        and w.reviewed_at >= b.starts_at and w.reviewed_at < b.ends_at
    ),
    (
      select coalesce(sum(d.bonus_cents), 0)::text
      from public.deposit_requests d
      where d.casino_id = target_casino and d.status = 'accepted' and d.bonus_cents > 0
        and d.reviewed_at >= b.starts_at and d.reviewed_at < b.ends_at
    )
  from bounds b;
$$;
revoke all on function public.house_monthly_results(uuid) from public, anon, authenticated;
grant execute on function public.house_monthly_results(uuid) to authenticated;
