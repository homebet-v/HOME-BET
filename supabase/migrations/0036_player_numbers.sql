alter table public.profiles add column player_number integer;

with numbered_players as (
  select id, 19999 + row_number() over (order by created_at, id) as player_number
  from public.profiles
  where role = 'player'
)
update public.profiles p
set player_number = n.player_number
from numbered_players n
where p.id = n.id;

alter table public.profiles
  add constraint profiles_player_number_key unique (player_number),
  add constraint profiles_player_number_check check (
    (role <> 'player' or player_number is not null) and (player_number is null or player_number >= 20000)
  );

create sequence public.player_number_seq as integer minvalue 20000 start with 20000
  owned by public.profiles.player_number;
select setval('public.player_number_seq', coalesce(max(player_number)::bigint + 1, 20000), false)
from public.profiles;
revoke all on sequence public.player_number_seq from public, anon, authenticated, service_role;
grant usage on sequence public.player_number_seq to service_role;

create function public.assign_player_number()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.player_number := old.player_number;
  else
    new.player_number := null;
  end if;

  if new.role = 'player' and new.player_number is null then
    new.player_number := nextval('public.player_number_seq');
  end if;
  return new;
end;
$$;
revoke all on function public.assign_player_number() from public, anon, authenticated;
grant execute on function public.assign_player_number() to service_role;

create trigger assign_player_number before insert or update of role, player_number on public.profiles
for each row execute function public.assign_player_number();

-- Registration already creates a profile through the Auth trigger. Skip the
-- duplicate insert during reconciliation so it does not consume another ID.
create or replace function public.ensure_ci_player_profile(target_user uuid, target_casino uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, casino_id, role, display_name, identity_number)
  select u.id, c.id, 'player',
    nullif(left(trim(u.raw_user_meta_data ->> 'display_name'), 80), ''),
    case when u.raw_user_meta_data ->> 'identity_number' ~ '^[0-9]{5,15}$'
      then u.raw_user_meta_data ->> 'identity_number' end
  from auth.users u
  join public.casinos c on c.id = target_casino and c.status = 'active'
    and c.slug = u.raw_app_meta_data ->> 'player_casino_slug'
  where u.id = target_user and u.email ~ '^[0-9a-f]{64}@players\.homebet\.example$'
    and not exists (select 1 from public.profiles p where p.id = u.id)
  on conflict (id) do nothing;

  return exists (
    select 1 from public.profiles
    where id = target_user and casino_id = target_casino and role = 'player'
  );
end;
$$;
