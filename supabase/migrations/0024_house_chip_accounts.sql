create table public.house_chip_entries (
  id uuid primary key default gen_random_uuid(),
  casino_id uuid not null references public.casinos(id),
  amount_cents bigint not null,
  actor_id uuid references public.profiles(id) on delete set null,
  reason text not null default '',
  player_entry_id uuid unique references public.ledger_entries(id),
  created_at timestamptz not null default now(),
  check (
    (amount_cents > 0 and player_entry_id is null and char_length(trim(reason)) between 1 and 120)
    or (amount_cents < 0 and player_entry_id is not null and reason = '')
  )
);

create index house_chip_entries_casino_idx on public.house_chip_entries (casino_id, created_at desc, id desc);
alter table public.house_chip_entries enable row level security;
revoke all on public.house_chip_entries from public, anon, authenticated, service_role;
grant select on public.house_chip_entries to authenticated;
grant select, insert on public.house_chip_entries to service_role;
create policy house_chip_entries_read on public.house_chip_entries for select to authenticated
using (public.can_manage_house(casino_id));

create function public.assign_house_chips(target_casino uuid, actor uuid, cents bigint, note text, request_ref uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  house_status text;
  previous public.house_chip_entries;
begin
  if cents is null or cents not between 1 and 100000000 or request_ref is null
    or coalesce(char_length(trim(note)), 0) not between 1 and 120
    or not exists (select 1 from public.profiles where id = actor and role = 'superadmin')
  then return false; end if;

  select status into house_status from public.casinos where id = target_casino for no key update;
  if not found then return false; end if;

  select * into previous from public.house_chip_entries where id = request_ref;
  if found then
    return previous.casino_id = target_casino and previous.actor_id = actor
      and previous.amount_cents = cents and previous.reason = trim(note);
  end if;
  if house_status <> 'active' then return false; end if;

  insert into public.house_chip_entries (id, casino_id, amount_cents, actor_id, reason)
  values (request_ref, target_casino, cents, actor, trim(note));
  return true;
end;
$$;
revoke all on function public.assign_house_chips(uuid, uuid, bigint, text, uuid) from public, anon, authenticated;
grant execute on function public.assign_house_chips(uuid, uuid, bigint, text, uuid) to service_role;

create function public.debit_house_chip_account()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  available numeric;
begin
  -- Serialize assignments and player credits on the same house row.
  perform 1 from public.casinos where id = new.casino_id for no key update;
  select coalesce(sum(amount_cents), 0) into available
    from public.house_chip_entries where casino_id = new.casino_id;
  if available < new.amount_cents then
    raise sqlstate 'PT422' using message = 'Saldo de fichas insuficiente en la casa';
  end if;

  insert into public.house_chip_entries (casino_id, amount_cents, actor_id, player_entry_id)
  values (new.casino_id, -new.amount_cents, new.adjustment_actor, new.id);
  return new;
end;
$$;
revoke all on function public.debit_house_chip_account() from public, anon, authenticated;
grant execute on function public.debit_house_chip_account() to service_role;

create trigger debit_house_chip_account
after insert on public.ledger_entries
for each row when (new.kind = 'adjustment' and new.amount_cents > 0)
execute function public.debit_house_chip_account();

create function public.home_chip_accounts()
returns table (
  casino_id uuid, casino_name text, casino_slug text, casino_status text,
  credited_cents bigint, player_balance_cents bigint, net_play_cents bigint,
  available_cents bigint, assigned_cents bigint
)
language sql stable security invoker set search_path = '' as $$
  select s.casino_id, s.casino_name, c.slug, c.status,
    s.credited_cents, s.player_balance_cents, s.net_play_cents,
    coalesce(h.available_cents, 0)::bigint, coalesce(h.assigned_cents, 0)::bigint
  from public.home_chip_summaries() s
  join public.casinos c on c.id = s.casino_id
  left join (
    select l.casino_id, sum(l.amount_cents) as available_cents,
      sum(l.amount_cents) filter (where l.amount_cents > 0) as assigned_cents
    from public.house_chip_entries l group by l.casino_id
  ) h on h.casino_id = s.casino_id
  order by s.casino_name, s.casino_id;
$$;
revoke all on function public.home_chip_accounts() from public, anon;
grant execute on function public.home_chip_accounts() to authenticated;

create function public.house_chip_balance(target_casino uuid)
returns bigint language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(l.amount_cents), 0)::bigint
  from public.house_chip_entries l where l.casino_id = target_casino
  having public.can_manage_house(target_casino);
$$;
revoke all on function public.house_chip_balance(uuid) from public, anon;
grant execute on function public.house_chip_balance(uuid) to authenticated;
