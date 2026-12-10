create function public.home_chip_summaries()
returns table (
  casino_id uuid,
  casino_name text,
  credited_cents bigint,
  player_balance_cents bigint,
  net_play_cents bigint
)
language sql stable security invoker set search_path = '' as $$
  select
    c.id,
    c.name,
    coalesce(sum(l.amount_cents) filter (where l.kind = 'adjustment' and l.amount_cents > 0), 0)::bigint,
    coalesce(sum(l.amount_cents), 0)::bigint,
    coalesce(-sum(l.amount_cents) filter (where l.kind in ('stake', 'win')), 0)::bigint
  from public.casinos c
  left join public.ledger_entries l on l.casino_id = c.id
  where (select public.current_role()) = 'superadmin'
  group by c.id, c.name
  order by c.name, c.id;
$$;

revoke all on function public.home_chip_summaries() from public, anon;
grant execute on function public.home_chip_summaries() to authenticated;
