alter table public.house_messages add column edited_at timestamptz;

create function public.edit_house_message(
  target_casino uuid,
  target_message uuid,
  message_body text,
  expected_edited_at timestamptz
)
returns text language plpgsql security definer set search_path = '' as $$
declare
  current_body text;
  current_edit timestamptz;
  attachment text;
  clean_body text := btrim(message_body);
begin
  if auth.uid() is null
    or not public.can_manage_house(target_casino)
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active')
    or clean_body is null or char_length(clean_body) > 2000
  then return 'denied'; end if;

  select body, edited_at, image_path
    into current_body, current_edit, attachment
    from public.house_messages
    where id = target_message and casino_id = target_casino
      and author_id = auth.uid() and author_side = 'house'
    for update;

  if not found or (clean_body = '' and attachment is null) then return 'denied'; end if;
  if clean_body = current_body then return 'saved'; end if;
  if current_edit is distinct from expected_edited_at then return 'conflict'; end if;

  update public.house_messages set body = clean_body, edited_at = clock_timestamp()
    where id = target_message and casino_id = target_casino;
  return 'saved';
end;
$$;

revoke all on function public.edit_house_message(uuid, uuid, text, timestamptz) from public, anon;
grant execute on function public.edit_house_message(uuid, uuid, text, timestamptz) to authenticated;
