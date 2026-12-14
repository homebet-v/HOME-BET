create function public.list_house_withdrawals(
  target_casino uuid, state_filter text, search_term text, row_offset integer
)
returns table (
  id uuid, player_name text, player_ci text, status text, requested_cents bigint,
  created_at timestamptz, payout_method text
)
language sql stable security invoker set search_path = '' as $$
  with authorized as materialized (
    select target_casino as casino_id where public.can_operate_house(target_casino)
  )
  select r.id, p.display_name, p.identity_number, r.status, r.requested_cents, r.created_at, r.payout_method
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
    or strpos(lower(concat_ws(' ', p.display_name, p.identity_number, r.id::text)), lower(search_term)) > 0
  )
  order by r.created_at desc, r.id desc
  limit 21 offset greatest(row_offset, 0);
$$;
revoke all on function public.list_house_withdrawals(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.list_house_withdrawals(uuid, text, text, integer) to authenticated;

create function public.reject_player_withdrawal(target_casino uuid, target_id uuid, actor_id uuid, explanation text)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  previous_status text;
  reason_text text := regexp_replace(coalesce(explanation, ''), '^\s+|\s+$', '', 'g');
begin
  if char_length(reason_text) not between 1 and 1000 then
    raise sqlstate 'PT400' using message = 'Indicá el motivo del rechazo';
  end if;

  select status into previous_status
  from public.withdrawal_requests
  where id = target_id and casino_id = target_casino
  for update;

  -- Keep the existing authorization, terminal-state checks and hold release
  -- in the same transaction as the reason.
  perform public.review_player_withdrawal(target_casino, target_id, actor_id, 'rejected');
  if previous_status <> 'rejected' then
    update public.withdrawal_requests set reason = reason_text where id = target_id and casino_id = target_casino;
  end if;
end;
$$;
revoke all on function public.reject_player_withdrawal(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.reject_player_withdrawal(uuid, uuid, uuid, text) to service_role;
