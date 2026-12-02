alter table public.house_message_threads
  add column last_author_side text check (last_author_side in ('player', 'house')),
  add column resolved_at timestamptz;

update public.house_message_threads as thread
set last_author_side = (
  select message.author_side
  from public.house_messages as message
  where message.casino_id = thread.casino_id and message.player_id = thread.player_id
  order by message.created_at desc, message.id desc
  limit 1
);

create function public.track_house_message_author()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  update public.house_message_threads set last_author_side = new.author_side
  where casino_id = new.casino_id and player_id = new.player_id;
  return new;
end;
$$;

create trigger house_message_last_author after insert on public.house_messages
for each row execute function public.track_house_message_author();

create function public.track_house_message_resolution()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    new.resolved_at := case when new.status = 'resolved' then statement_timestamp() else null end;
  end if;
  return new;
end;
$$;

create trigger house_message_resolution before update of status on public.house_message_threads
for each row execute function public.track_house_message_resolution();

create index house_message_inbox_queue
on public.house_message_threads(casino_id, status, last_author_side, last_message_at, player_id);

create function public.house_message_inbox_totals(target_casino uuid)
returns table (pending bigint, attending bigint, resolved_today bigint)
language sql stable security invoker set search_path = '' as $$
  select
    count(*) filter (where status = 'open' and last_author_side = 'player'),
    count(*) filter (where status = 'open' and last_author_side = 'house'),
    count(*) filter (where status = 'resolved' and resolved_at >= day_start and resolved_at < day_end)
  from public.house_message_threads
  cross join lateral (
    select
      date_trunc('day', now() at time zone 'America/Asuncion') at time zone 'America/Asuncion' as day_start,
      (date_trunc('day', now() at time zone 'America/Asuncion') + interval '1 day') at time zone 'America/Asuncion' as day_end
  ) as today
  where casino_id = target_casino and public.can_manage_house(target_casino);
$$;

revoke all on function public.track_house_message_author() from public, anon, authenticated;
revoke all on function public.track_house_message_resolution() from public, anon, authenticated;
revoke all on function public.house_message_inbox_totals(uuid) from public, anon;
grant execute on function public.house_message_inbox_totals(uuid) to authenticated;
