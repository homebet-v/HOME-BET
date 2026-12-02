create table public.house_message_threads (
  casino_id uuid not null references public.casinos(id),
  player_id uuid not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  last_message_at timestamptz not null default now(),
  primary key (casino_id, player_id),
  foreign key (player_id, casino_id) references public.profiles(id, casino_id)
);

create table public.house_messages (
  id uuid primary key,
  casino_id uuid not null,
  player_id uuid not null,
  author_id uuid not null references public.profiles(id),
  author_side text not null check (author_side in ('player', 'house')),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  foreign key (casino_id, player_id) references public.house_message_threads(casino_id, player_id)
);

create index house_message_inbox on public.house_message_threads(casino_id, status, last_message_at desc, player_id);
create index house_message_history on public.house_messages(casino_id, player_id, created_at desc, id desc);

alter table public.house_message_threads enable row level security;
alter table public.house_messages enable row level security;
revoke all on public.house_message_threads, public.house_messages from public, anon, authenticated;
grant select on public.house_message_threads, public.house_messages to authenticated;

create policy house_message_threads_read on public.house_message_threads for select to authenticated
  using (public.can_manage_house(casino_id) or (player_id = auth.uid() and casino_id = public.current_casino_id()));
create policy house_messages_read on public.house_messages for select to authenticated
  using (public.can_manage_house(casino_id) or (player_id = auth.uid() and casino_id = public.current_casino_id()));

create function public.send_house_message(target_casino uuid, target_player uuid, message_id uuid, message_body text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  sender uuid := auth.uid();
  side text;
  message_time timestamptz;
begin
  if sender is null or message_id is null or message_body is null
    or char_length(btrim(message_body)) not between 1 and 2000
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active')
  then return false; end if;

  if public.can_manage_house(target_casino) then
    side := 'house';
  elsif sender = target_player and public.current_role() = 'player' and public.current_casino_id() = target_casino then
    side := 'player';
    insert into public.house_message_threads(casino_id, player_id)
      values (target_casino, target_player) on conflict do nothing;
  else return false;
  end if;

  perform 1 from public.house_message_threads
    where casino_id = target_casino and player_id = target_player for update;
  if not found then return false; end if;

  insert into public.house_messages(id, casino_id, player_id, author_id, author_side, body, created_at)
    values (message_id, target_casino, target_player, sender, side, btrim(message_body), clock_timestamp())
    on conflict (id) do nothing returning created_at into message_time;
  if not found then
    return exists (select 1 from public.house_messages
      where id = message_id and casino_id = target_casino and player_id = target_player
        and author_id = sender and body = btrim(message_body));
  end if;

  update public.house_message_threads set status = 'open', last_message_at = greatest(last_message_at, message_time)
    where casino_id = target_casino and player_id = target_player;
  return true;
end;
$$;

create function public.set_house_message_status(target_casino uuid, target_player uuid, next_status text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public.can_manage_house(target_casino), false) or next_status is null
    or next_status not in ('open', 'resolved')
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active')
  then return false; end if;

  update public.house_message_threads set status = next_status
    where casino_id = target_casino and player_id = target_player;
  return found;
end;
$$;

revoke all on function public.send_house_message(uuid, uuid, uuid, text) from public, anon;
revoke all on function public.set_house_message_status(uuid, uuid, text) from public, anon;
grant execute on function public.send_house_message(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.set_house_message_status(uuid, uuid, text) to authenticated;
