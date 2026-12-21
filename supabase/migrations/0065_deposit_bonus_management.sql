alter table public.deposit_bonuses
  alter column starts_at drop not null,
  alter column ends_at drop not null,
  add column enabled boolean not null default true,
  add column deleted_at timestamptz,
  add constraint deposit_bonus_deleted_disabled check (deleted_at is null or not enabled);

grant update (name, kind, amount, minimum_cents, maximum_cents, cap_cents, starts_at, ends_at, enabled, deleted_at)
  on public.deposit_bonuses to authenticated;

alter policy bonus_read on public.deposit_bonuses using (
  public.can_manage_house(casino_id)
  or (public.current_role() = 'player' and casino_id = public.current_casino_id()
    and enabled and deleted_at is null
    and (starts_at is null or now() >= starts_at)
    and (ends_at is null or now() < ends_at))
);

-- Keep the original row for deposits referencing it. The credited reward is fixed at submission.
create or replace function public.submit_player_deposit(
  target_casino uuid, target_player uuid, target_id uuid, requested_amount bigint, receipt text, bonus uuid
)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  reward bigint := 0;
  rule public.deposit_bonuses;
  submitted_at timestamptz := now();
begin
  if requested_amount is null or requested_amount not between 1 and 100000000 or receipt is null
    or not exists (select 1 from public.profiles p join public.casinos c on c.id = p.casino_id
    where p.id = target_player and p.casino_id = target_casino and p.role = 'player'
      and p.verified_at is not null and c.status = 'active')
    or receipt not like target_casino::text || '/' || target_player::text || '/deposits/' || target_id::text || '.%'
  then raise exception 'Operation not authorized'; end if;

  if bonus is not null then
    select * into rule from public.deposit_bonuses b
    where b.id = bonus and b.casino_id = target_casino and b.enabled and b.deleted_at is null
      and (b.starts_at is null or submitted_at >= b.starts_at)
      and (b.ends_at is null or submitted_at < b.ends_at)
      and requested_amount >= b.minimum_cents and (b.maximum_cents is null or requested_amount <= b.maximum_cents)
    for share;
    if not found then raise exception 'Invalid deposit bonus'; end if;
    reward := least(rule.cap_cents, case when rule.kind = 'fixed' then rule.amount else requested_amount * rule.amount / 10000 end);
  end if;

  insert into public.deposit_requests (id, casino_id, player_id, requested_cents, receipt_path, created_at, bonus_id, bonus_cents)
  values (target_id, target_casino, target_player, requested_amount, receipt, submitted_at, bonus, reward);
end;
$$;
revoke all on function public.submit_player_deposit(uuid, uuid, uuid, bigint, text, uuid) from public, anon, authenticated;
grant execute on function public.submit_player_deposit(uuid, uuid, uuid, bigint, text, uuid) to service_role;

