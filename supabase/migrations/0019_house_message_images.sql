alter table public.house_messages
  add column image_path text,
  drop constraint house_messages_body_check;

alter table public.house_messages add constraint house_messages_body_check
  check (char_length(btrim(body)) <= 2000 and (btrim(body) <> '' or image_path is not null));

create function public.send_house_message_with_image(target_casino uuid, target_player uuid, message_id uuid, message_body text, attachment_path text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  sender uuid := auth.uid();
  side text;
  message_time timestamptz;
begin
  if sender is null or message_id is null or message_body is null
    or char_length(btrim(message_body)) > 2000
    or (btrim(message_body) = '' and attachment_path is null)
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active')
  then return false; end if;

  if public.can_manage_house(target_casino) then
    if attachment_path is not null then return false; end if;
    side := 'house';
  elsif sender = target_player and public.current_role() = 'player' and public.current_casino_id() = target_casino then
    side := 'player';
    if attachment_path is not null and (
      attachment_path !~ ('^' || target_casino::text || '/' || target_player::text || '/messages/' || message_id::text || '-[0-9a-f]{64}[.]jpg$')
      or not exists (select 1 from storage.objects where bucket_id = 'house-documents' and name = attachment_path)
    ) then return false; end if;
    insert into public.house_message_threads(casino_id, player_id)
      values (target_casino, target_player) on conflict do nothing;
  else return false;
  end if;

  perform 1 from public.house_message_threads
    where casino_id = target_casino and player_id = target_player for update;
  if not found then return false; end if;

  insert into public.house_messages(id, casino_id, player_id, author_id, author_side, body, image_path, created_at)
    values (message_id, target_casino, target_player, sender, side, btrim(message_body), attachment_path, clock_timestamp())
    on conflict (id) do nothing returning created_at into message_time;
  if not found then
    return exists (select 1 from public.house_messages
      where id = message_id and casino_id = target_casino and player_id = target_player
        and author_id = sender and body = btrim(message_body) and image_path is not distinct from attachment_path);
  end if;

  update public.house_message_threads set status = 'open', last_message_at = greatest(last_message_at, message_time)
    where casino_id = target_casino and player_id = target_player;
  return true;
end;
$$;

revoke all on function public.send_house_message_with_image(uuid, uuid, uuid, text, text) from public, anon;
grant execute on function public.send_house_message_with_image(uuid, uuid, uuid, text, text) to authenticated;

create or replace function public.send_house_message(target_casino uuid, target_player uuid, message_id uuid, message_body text)
returns boolean language sql security invoker set search_path = '' as $$
  select public.send_house_message_with_image(target_casino, target_player, message_id, message_body, null);
$$;
