alter table public.deposit_requests
  add column player_notice_amount_cents bigint check (player_notice_amount_cents > 0),
  add column player_notice_seen_at timestamptz;

create index deposit_requests_unseen_player_notices
  on public.deposit_requests (casino_id, player_id, reviewed_at, id)
  where player_notice_amount_cents is not null and player_notice_seen_at is null;

-- The notice records exactly what was credited, including any bonus.
create function public.prepare_player_deposit_notice()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select amount_cents into new.player_notice_amount_cents
    from public.ledger_entries
    where deposit_id = new.id and casino_id = new.casino_id and player_id = new.player_id
      and kind = 'adjustment' and amount_cents > 0;
  return new;
end;
$$;

create trigger prepare_player_deposit_notice before update of status on public.deposit_requests
for each row when (old.status is distinct from new.status and new.status = 'accepted')
execute function public.prepare_player_deposit_notice();

create function public.broadcast_player_deposit_notice()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- The topic is already private to this player. The amount is read through the Data API with RLS.
  perform realtime.send(
    '{}'::jsonb, 'deposit_credited',
    'house-chat:player:' || new.casino_id::text || ':' || new.player_id::text, true
  );
  return new;
exception when others then
  raise warning 'Player deposit notice broadcast failed (SQLSTATE %)', sqlstate;
  return new;
end;
$$;

create trigger broadcast_player_deposit_notice after update of status on public.deposit_requests
for each row when (old.status is distinct from new.status and new.status = 'accepted'
  and new.player_notice_amount_cents is not null)
execute function public.broadcast_player_deposit_notice();

create function public.mark_player_deposit_notice_seen(target_casino uuid, target_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.deposit_requests set player_notice_seen_at = now()
  where id = target_id and casino_id = target_casino and player_id = auth.uid()
    and casino_id = public.current_casino_id() and public.current_role() = 'player'
    and player_notice_amount_cents is not null and player_notice_seen_at is null;
$$;

revoke all on function public.prepare_player_deposit_notice(),
  public.broadcast_player_deposit_notice(), public.mark_player_deposit_notice_seen(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.mark_player_deposit_notice_seen(uuid, uuid) to authenticated;
