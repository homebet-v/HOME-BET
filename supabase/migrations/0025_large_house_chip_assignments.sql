create or replace function public.assign_house_chips(target_casino uuid, actor uuid, cents bigint, note text, request_ref uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  house_status text;
  previous public.house_chip_entries;
  assigned numeric;
  -- Reserve amounts travel through JSON as exact JavaScript integers in cents.
  max_exact_cents constant bigint := 9007199254740991;
begin
  if cents is null or cents <= 0 or request_ref is null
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

  select coalesce(sum(amount_cents), 0) into assigned from public.house_chip_entries
  where casino_id = target_casino and amount_cents > 0;
  if assigned + cents > max_exact_cents then
    raise sqlstate 'PT422' using message = 'La asignación supera la precisión de la cuenta';
  end if;

  insert into public.house_chip_entries (id, casino_id, amount_cents, actor_id, reason)
  values (request_ref, target_casino, cents, actor, trim(note));
  return true;
end;
$$;
