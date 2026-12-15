create table public.house_panel_activity (
  id bigint generated always as identity primary key,
  casino_id uuid not null references public.casinos(id),
  created_at timestamptz not null default clock_timestamp(),
  actor_id uuid,
  actor_name text,
  actor_role text check (actor_role in ('superadmin', 'casino_admin', 'cashier')),
  category text not null check (category in ('funds', 'players', 'messages', 'settings', 'access')),
  action text not null,
  target_id uuid,
  target_name text,
  amount_cents bigint,
  detail text
);

create index house_panel_activity_recent on public.house_panel_activity (casino_id, created_at desc, id desc);
create index house_panel_activity_category on public.house_panel_activity (casino_id, category, created_at desc, id desc);
create index house_panel_activity_actor on public.house_panel_activity (casino_id, actor_id, created_at desc, id desc);

alter table public.house_panel_activity enable row level security;
revoke all on public.house_panel_activity from public, anon, authenticated, service_role;
grant select on public.house_panel_activity to authenticated;
create policy house_panel_activity_read on public.house_panel_activity for select to authenticated
using (public.can_manage_house(casino_id) or (actor_id = auth.uid() and public.cashier_can_operate(casino_id)));

-- Snapshot names so the event stays readable after later profile changes.
create function public.write_house_panel_activity(
  house uuid, actor uuid, event_category text, event_action text, subject uuid,
  event_amount bigint default null, event_detail text default null,
  event_time timestamptz default clock_timestamp(), subject_name text default null
) returns void
language sql security definer set search_path = '' as $$
  insert into public.house_panel_activity (
    casino_id, created_at, actor_id, actor_name, actor_role, category, action,
    target_id, target_name, amount_cents, detail
  )
  select house, event_time, a.id, coalesce(nullif(cp.name, ''), nullif(a.display_name, '')), a.role,
    event_category, event_action, subject, coalesce(subject_name, p.display_name),
    event_amount, event_detail
  from public.profiles a
  left join public.cashier_plans cp on cp.auth_user_id = a.id and cp.casino_id = house
  left join public.profiles p on p.id = subject and p.casino_id = house
  where a.id = actor and (a.role = 'superadmin'
    or (a.casino_id = house and a.role in ('casino_admin', 'cashier')));
$$;
revoke all on function public.write_house_panel_activity(uuid, uuid, text, text, uuid, bigint, text, timestamptz, text)
  from public, anon, authenticated, service_role;

-- Auth and private file access go through separate services.
create function public.record_house_panel_access(house uuid, actor uuid, event_action text, subject uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  case event_action
    when 'signed_in', 'signed_out', 'password_changed' then
      perform public.write_house_panel_activity(house, actor, 'access', event_action, subject);
    when 'identity_opened' then
      perform public.write_house_panel_activity(house, actor, 'players', event_action, subject);
    when 'receipt_opened', 'withdrawal_opened' then
      perform public.write_house_panel_activity(house, actor, 'funds', event_action, subject);
    else raise exception 'Invalid panel access event';
  end case;
end;
$$;
revoke all on function public.record_house_panel_access(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.record_house_panel_access(uuid, uuid, text, uuid) to service_role;

-- These operations share their transaction with their audit entry.
create function public.track_house_panel_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  category text;
  action text;
  subject uuid;
  subject_name text;
  amount bigint;
  detail text;
begin
  case tg_table_name
    when 'deposit_requests' then
      if new.claimed_by is null or new.status = 'pending' then return new; end if;
      if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
      if new.is_manual and new.status = 'reviewing' then return new; end if;
      actor := new.claimed_by;
      category := 'funds';
      action := case when new.is_manual then 'manual_deposit' else 'deposit_' || new.status end;
      subject := new.player_id;
      amount := new.requested_cents + case when new.status = 'accepted' then new.bonus_cents else 0 end;
      detail := new.id::text;
    when 'withdrawal_requests' then
      if new.claimed_by is null or new.status = 'pending' then return new; end if;
      if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
      actor := new.claimed_by;
      category := 'funds';
      action := case when new.payout_method = 'manual' then 'manual_withdrawal' else 'withdrawal_' || new.status end;
      subject := new.player_id;
      amount := new.requested_cents;
      detail := '#' || new.request_number::text;
    when 'ledger_entries' then
      if new.kind <> 'adjustment' or new.deposit_id is not null then return new; end if;
      actor := new.adjustment_actor;
      category := 'funds';
      action := 'chips_adjusted';
      subject := new.player_id;
      amount := new.amount_cents;
    when 'house_chip_entries' then
      if new.player_entry_id is not null then return new; end if;
      actor := new.actor_id;
      category := 'funds';
      action := 'house_chips_assigned';
      amount := new.amount_cents;
    when 'profiles' then
      if actor is null or new.role <> 'player' or actor = new.id then return new; end if;
      category := 'players';
      subject := new.id;
      if (new.verified_at, new.verification_decision) is distinct from (old.verified_at, old.verification_decision) then
        action := 'player_' || case when new.verified_at is not null then 'verified' else new.verification_decision end;
      elsif (new.display_name, new.identity_details) is distinct from (old.display_name, old.identity_details) then
        action := 'player_updated';
      end if;
    when 'player_restrictions' then
      if actor is null or actor is distinct from new.updated_by then return new; end if;
      category := 'players';
      subject := new.player_id;
      action := 'restriction_changed';
      detail := concat_ws(' · ',
        case when new.deposit_blocked is distinct from coalesce(old.deposit_blocked, false)
          then case when new.deposit_blocked then 'Cargas bloqueadas' else 'Cargas habilitadas' end end,
        case when new.withdrawal_blocked is distinct from coalesce(old.withdrawal_blocked, false)
          then case when new.withdrawal_blocked then 'Retiros bloqueados' else 'Retiros habilitados' end end,
        case when new.permanently_blocked is distinct from coalesce(old.permanently_blocked, false)
          then case when new.permanently_blocked then 'Cuenta bloqueada' else 'Cuenta habilitada' end end,
        case when new.blocked_ip is distinct from old.blocked_ip
          then case when new.blocked_ip is not null then 'Bloqueo por IP activado' else 'Bloqueo por IP levantado' end end
      );
      if detail = '' then return new; end if;
    when 'player_admin_notes' then
      if tg_op = 'UPDATE' and new.note is not distinct from old.note then return new; end if;
      actor := new.updated_by;
      category := 'players';
      action := 'player_note_saved';
      subject := new.player_id;
    when 'player_support_sessions' then
      if new.started_at is null or old.started_at is not null then return new; end if;
      actor := new.actor_id;
      category := 'access';
      action := 'player_support_started';
      subject := new.player_id;
    when 'house_messages' then
      if new.author_side <> 'house' then return new; end if;
      category := 'messages';
      subject := new.player_id;
      if tg_op = 'INSERT' then
        actor := new.author_id;
        action := 'message_sent';
      elsif new.edited_at is distinct from old.edited_at then
        action := 'message_edited';
      end if;
    when 'house_message_threads' then
      if new.status is not distinct from old.status then return new; end if;
      category := 'messages';
      action := case new.status when 'resolved' then 'thread_resolved' else 'thread_reopened' end;
      subject := new.player_id;
    when 'cashier_access_events' then
      actor := new.actor_id;
      category := 'access';
      action := 'cashier_' || new.kind;
      subject := new.cashier_id;
      select name into subject_name from public.cashier_plans where id = subject and casino_id = new.casino_id;
    when 'cashier_plans' then
      category := 'settings';
      action := 'cashier_plan_created';
      subject := new.id;
      subject_name := new.name;
    when 'deposit_bonuses' then
      category := 'settings';
      action := case tg_op when 'INSERT' then 'bonus_created' else 'bonus_updated' end;
      subject := new.id;
      subject_name := new.name;
    when 'cashback_rules' then
      category := 'settings';
      action := case when new.enabled then 'cashback_enabled' else 'cashback_disabled' end;
      subject := new.id;
      detail := concat(case new.cadence when 'weekly' then 'Semanal' else 'Mensual' end,
        ' · ', trim_scale(new.rate_bps::numeric / 100), '%');
    when 'casino_games' then
      if tg_op = 'UPDATE' and new.enabled is not distinct from old.enabled then return new; end if;
      category := 'settings';
      action := case when new.enabled then 'game_enabled' else 'game_disabled' end;
      subject := new.game_id;
      select name into subject_name from public.games where id = subject;
  end case;
  if action is not null and actor is not null then
    perform public.write_house_panel_activity(new.casino_id, actor, category, action, subject, amount, detail,
      clock_timestamp(), subject_name);
  end if;
  return new;
end;
$$;
revoke all on function public.track_house_panel_activity() from public, anon, authenticated, service_role;

create trigger panel_activity_deposits after insert or update of status on public.deposit_requests
for each row execute function public.track_house_panel_activity();
create trigger panel_activity_withdrawals after insert or update of status on public.withdrawal_requests
for each row execute function public.track_house_panel_activity();
create trigger panel_activity_player_chips after insert on public.ledger_entries
for each row when (new.kind = 'adjustment' and new.adjustment_actor is not null and new.deposit_id is null)
execute function public.track_house_panel_activity();
create trigger panel_activity_house_chips after insert on public.house_chip_entries
for each row when (new.player_entry_id is null and new.actor_id is not null)
execute function public.track_house_panel_activity();
create trigger panel_activity_profiles after update of display_name, identity_details, verified_at, verification_decision on public.profiles
for each row when (new.role = 'player') execute function public.track_house_panel_activity();
create trigger panel_activity_restrictions after insert or update of deposit_blocked, withdrawal_blocked, permanently_blocked, blocked_ip
on public.player_restrictions for each row execute function public.track_house_panel_activity();
create trigger panel_activity_notes after insert or update of note on public.player_admin_notes
for each row execute function public.track_house_panel_activity();
create trigger panel_activity_support after update of started_at on public.player_support_sessions
for each row execute function public.track_house_panel_activity();
create trigger panel_activity_messages after insert or update of edited_at on public.house_messages
for each row when (new.author_side = 'house') execute function public.track_house_panel_activity();
create trigger panel_activity_threads after update of status on public.house_message_threads
for each row execute function public.track_house_panel_activity();
create trigger panel_activity_cashier_access after insert on public.cashier_access_events
for each row execute function public.track_house_panel_activity();
create trigger panel_activity_cashier_plans after insert on public.cashier_plans
for each row execute function public.track_house_panel_activity();
create trigger panel_activity_bonuses after insert or update on public.deposit_bonuses
for each row execute function public.track_house_panel_activity();
create trigger panel_activity_cashback after insert on public.cashback_rules
for each row execute function public.track_house_panel_activity();
create trigger panel_activity_games after insert or update of enabled on public.casino_games
for each row execute function public.track_house_panel_activity();

create or replace function public.save_house_deposit_account(
  target_casino uuid, actor_id uuid, holder text, identity text, payout_alias text, bank text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  cleaned_holder text := trim(regexp_replace(coalesce(holder, ''), '\s+', ' ', 'g'));
  cleaned_identity text := regexp_replace(coalesce(identity, ''), '[^0-9]', '', 'g');
  cleaned_alias text := trim(regexp_replace(coalesce(payout_alias, ''), '\s+', ' ', 'g'));
  cleaned_bank text := trim(regexp_replace(coalesce(bank, ''), '\s+', ' ', 'g'));
begin
  if target_casino is null or actor_id is null
    or length(cleaned_holder) not between 2 and 80
    or cleaned_identity !~ '^[0-9]{4,12}$'
    or length(cleaned_alias) not between 3 and 40
    or length(cleaned_bank) not between 2 and 60
    or not exists (
      select 1 from public.profiles p
      join public.casinos c on c.id = target_casino and c.status = 'active'
      where p.id = actor_id and (p.role = 'superadmin' or (p.role = 'casino_admin' and p.casino_id = c.id))
    )
  then raise exception 'Operation not authorized'; end if;

  insert into public.house_deposit_accounts (casino_id, holder_name, identity_number, alias, bank_name)
  values (target_casino, cleaned_holder, cleaned_identity, cleaned_alias, cleaned_bank)
  on conflict (casino_id) do update set
    holder_name = excluded.holder_name,
    identity_number = excluded.identity_number,
    alias = excluded.alias,
    bank_name = excluded.bank_name,
    updated_at = now();
  perform public.write_house_panel_activity(target_casino, actor_id, 'settings', 'deposit_account_saved', null);
end;
$$;

-- Only import events with a saved actor and a timestamp for that operation.
with previous (house, actor, event_time, category, action, subject, amount, detail, actor_name, subject_name) as (
  select casino_id, claimed_by, reviewed_at, 'funds',
    case when is_manual then 'manual_deposit' else 'deposit_' || status end,
    player_id, requested_cents + case when status = 'accepted' then bonus_cents else 0 end, id::text,
    null::text, null::text
  from public.deposit_requests where reviewed_at is not null and status in ('accepted', 'rejected')
  union all
  select casino_id, claimed_by, reviewed_at, 'funds',
    case when payout_method = 'manual' then 'manual_withdrawal' else 'withdrawal_' || status end,
    player_id, requested_cents, '#' || request_number, null, null
  from public.withdrawal_requests where reviewed_at is not null and status in ('accepted', 'rejected')
  union all
  select casino_id, adjustment_actor, created_at, 'funds', 'chips_adjusted', player_id, amount_cents, null, null, null
  from public.ledger_entries where kind = 'adjustment' and deposit_id is null and adjustment_actor is not null
  union all
  select casino_id, actor_id, created_at, 'funds', 'house_chips_assigned', null, amount_cents, null, null, null
  from public.house_chip_entries where player_entry_id is null and actor_id is not null
  union all
  select casino_id, verified_by, verified_at, 'players', 'player_verified', id, null, null, null, null
  from public.profiles where role = 'player' and verified_at is not null and verified_by is not null
  union all
  select casino_id, author_id, created_at, 'messages', 'message_sent', player_id, null, null, null, null
  from public.house_messages where author_side = 'house'
  union all
  select casino_id, actor_id, started_at, 'access', 'player_support_started', player_id, null, null, null, null
  from public.player_support_sessions where started_at is not null
  union all
  select e.casino_id, e.actor_id, e.created_at, 'access', 'cashier_' || e.kind, e.cashier_id, null, null, e.actor_name, c.name
  from public.cashier_access_events e join public.cashier_plans c on c.id = e.cashier_id and c.casino_id = e.casino_id
)
insert into public.house_panel_activity (
  casino_id, actor_id, created_at, category, action, target_id, amount_cents, detail,
  actor_name, actor_role, target_name
)
select h.house, h.actor, h.event_time, h.category, h.action, h.subject, h.amount, h.detail,
  coalesce(h.actor_name, cp.name, a.display_name), a.role, coalesce(h.subject_name, p.display_name)
from previous h
left join public.profiles a on a.id = h.actor and (a.role = 'superadmin'
  or (a.casino_id = h.house and a.role in ('casino_admin', 'cashier')))
left join public.cashier_plans cp on cp.auth_user_id = a.id and cp.casino_id = h.house
left join public.profiles p on p.id = h.subject and p.casino_id = h.house
where a.id is not null or h.actor_name is not null;
