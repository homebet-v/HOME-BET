create policy house_message_broadcast_read
on realtime.messages for select to authenticated
using (
  extension = 'broadcast' and (
    (select realtime.topic()) =
      'house-chat:player:' || (select public.current_casino_id())::text || ':' || (select auth.uid())::text
    and (select public.current_role()) = 'player'
    or exists (
      select 1 from public.casinos as casino
      where (select realtime.topic()) = 'house-chat:admin:' || casino.id::text
        and public.can_manage_house(casino.id)
    )
  )
);

create function public.broadcast_new_house_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(
    jsonb_build_object('playerId', new.player_id, 'senderId', new.author_id),
    'message_created', 'house-chat:admin:' || new.casino_id::text, true
  );

  if new.author_side = 'house' then
    perform realtime.send(
      '{}'::jsonb, 'message_created',
      'house-chat:player:' || new.casino_id::text || ':' || new.player_id::text, true
    );
  end if;
  return new;
exception when others then
  raise warning 'House message broadcast failed (SQLSTATE %)', sqlstate;
  return new;
end;
$$;

revoke all on function public.broadcast_new_house_message() from public, anon, authenticated;

create trigger house_message_realtime after insert on public.house_messages
for each row execute function public.broadcast_new_house_message();
