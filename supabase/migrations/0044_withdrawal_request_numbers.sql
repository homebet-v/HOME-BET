alter table public.withdrawal_requests
  add column request_number integer generated always as identity (start with 10000000),
  add constraint withdrawal_requests_request_number_key unique (request_number);

drop function public.list_house_withdrawals(uuid, text, text, integer);
create function public.list_house_withdrawals(
  target_casino uuid, state_filter text, search_term text, row_offset integer
)
returns table (
  id uuid, player_name text, player_ci text, status text, requested_cents bigint,
  created_at timestamptz, payout_method text, request_number integer
)
language sql stable security invoker set search_path = '' as $$
  with authorized as materialized (
    select target_casino as casino_id where public.can_operate_house(target_casino)
  )
  select r.id, p.display_name, p.identity_number, r.status, r.requested_cents, r.created_at, r.payout_method, r.request_number
  from authorized a
  join public.withdrawal_requests r on r.casino_id = a.casino_id
  left join public.profiles p on p.id = r.player_id and p.casino_id = r.casino_id and p.role = 'player'
  where (
    state_filter = 'all'
    or (state_filter = 'unpaid' and r.status in ('pending', 'reviewing'))
    or (state_filter in ('accepted', 'rejected') and r.status = state_filter)
  )
  and (
    coalesce(search_term, '') = ''
    or r.request_number::text = ltrim(search_term, '#')
    or strpos(lower(concat_ws(' ', p.display_name, p.identity_number, r.id::text)), lower(search_term)) > 0
  )
  order by r.created_at desc, r.id desc
  limit 21 offset greatest(row_offset, 0);
$$;
revoke all on function public.list_house_withdrawals(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.list_house_withdrawals(uuid, text, text, integer) to authenticated;
