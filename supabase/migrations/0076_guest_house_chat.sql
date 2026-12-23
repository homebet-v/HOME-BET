-- A visitor gets a private conversation identity, separate from player accounts.
create table public.house_chat_guests (
  id uuid primary key default gen_random_uuid(),
  casino_id uuid not null references public.casinos(id),
  credential_hash text not null check (credential_hash ~ '^[0-9a-f]{64}$'),
  source_ip inet,
  created_at timestamptz not null default now(),
  unique (casino_id, credential_hash),
  unique (id, casino_id)
);
alter table public.house_chat_guests enable row level security;
revoke all on public.house_chat_guests from public, anon, authenticated, service_role;
grant select on public.house_chat_guests to service_role;
create index house_chat_guest_ip on public.house_chat_guests(casino_id, source_ip, created_at);

-- Preserve the conversation key and existing admin inbox, with mutually exclusive
-- references for registered players and visitors.
alter table public.house_message_threads
  drop constraint house_message_threads_player_id_casino_id_fkey,
  add column is_guest boolean not null default false,
  add column registered_player_id uuid generated always as (case when not is_guest then player_id end) stored,
  add column guest_id uuid generated always as (case when is_guest then player_id end) stored,
  add foreign key (registered_player_id, casino_id) references public.profiles(id, casino_id),
  add foreign key (guest_id, casino_id) references public.house_chat_guests(id, casino_id);
alter table public.house_messages alter column author_id drop not null,
  add constraint house_messages_author_check check (author_id is not null or author_side='player');

create function public.send_guest_house_message(target_casino uuid, credential text, message_id uuid, message_body text, source_ip inet)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  guest uuid;
  message_time timestamptz;
begin
  if credential is null or credential !~ '^[0-9a-f]{64}$' or message_id is null or message_body is null
    or char_length(btrim(message_body)) not between 1 and 2000
    or not exists(select 1 from public.casinos where id=target_casino and status='active')
  then return false; end if;
  if source_ip is not null then
    perform pg_advisory_xact_lock(hashtextextended(target_casino::text || ':' || source_ip::text,0));
  end if;
  select id into guest from public.house_chat_guests
    where casino_id=target_casino and credential_hash=credential for update;
  if not found then
    if source_ip is not null and (select count(*) from public.house_chat_guests g
      where g.casino_id=target_casino and g.source_ip=send_guest_house_message.source_ip
        and g.created_at>now()-interval '1 minute')>=5 then return false; end if;
    insert into public.house_chat_guests(casino_id,credential_hash,source_ip)
      values(target_casino,credential,source_ip)
      on conflict(casino_id,credential_hash) do nothing returning id into guest;
    if not found then
      select id into guest from public.house_chat_guests
        where casino_id=target_casino and credential_hash=credential for update;
    end if;
  end if;
  if exists(select 1 from public.house_messages where id=message_id) then
    return exists(select 1 from public.house_messages
      where id=message_id and casino_id=target_casino and player_id=guest
        and author_id is null and body=btrim(message_body));
  end if;
  if (select count(*) from public.house_messages where casino_id=target_casino
    and player_id=guest and author_id is null and created_at>now()-interval '1 minute')>=12 then return false; end if;
  insert into public.house_message_threads(casino_id,player_id,is_guest)
    values(target_casino,guest,true) on conflict(casino_id,player_id) do nothing;
  perform 1 from public.house_message_threads
    where casino_id=target_casino and player_id=guest and is_guest for update;
  if not found then return false; end if;
  insert into public.house_messages(id,casino_id,player_id,author_id,author_side,body,created_at)
    values(message_id,target_casino,guest,null,'player',btrim(message_body),clock_timestamp())
    on conflict(id) do nothing returning created_at into message_time;
  if not found then return false; end if;
  update public.house_message_threads set status='open',last_message_at=greatest(last_message_at,message_time)
    where casino_id=target_casino and player_id=guest;
  return true;
end;
$$;
revoke all on function public.send_guest_house_message(uuid,text,uuid,text,inet) from public, anon, authenticated, service_role;
grant execute on function public.send_guest_house_message(uuid,text,uuid,text,inet) to service_role;
