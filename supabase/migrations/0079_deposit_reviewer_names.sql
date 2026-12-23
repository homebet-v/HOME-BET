-- Reveal staff display names only to operators of the house whose deposits
-- reference them. The staff account UUID remains the internal claim key.
create function public.house_deposit_reviewers(target_casino uuid)
returns table(id uuid, reviewer_name text)
language sql stable security definer set search_path = '' as $$
  with authorized as materialized (
    select target_casino as casino_id where public.can_operate_house(target_casino)
  ), reviewers as (
    select distinct d.claimed_by
    from authorized a join public.deposit_requests d on d.casino_id=a.casino_id
    where d.claimed_by is not null
  )
  select p.id, coalesce(
    nullif(btrim(cp.name),''),
    nullif(btrim(p.display_name),''),
    case p.role when 'superadmin' then 'Home' when 'casino_admin' then 'Administrador'
      when 'cashier' then 'Cajero' else 'Operador' end || ' · ' || upper(right(p.id::text,6))
  )
  from reviewers r
  join public.profiles p on p.id=r.claimed_by
  left join public.cashier_plans cp on cp.auth_user_id=p.id and cp.casino_id=target_casino;
$$;
revoke all on function public.house_deposit_reviewers(uuid) from public, anon, authenticated, service_role;
grant execute on function public.house_deposit_reviewers(uuid) to authenticated;
