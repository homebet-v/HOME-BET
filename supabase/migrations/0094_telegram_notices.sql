-- Telegram notices. Each house connects up to five channels (deposits,
-- withdrawals, verifications, rollover, alerts), each one a bot and a chat.
-- Notices are only notices: nothing is approved from Telegram.
--
-- Events are queued in telegram_outbox inside the transaction that causes them,
-- so a notice exists only if the event happened. The app sends them: pg_net
-- calls its dispatch route right after the transaction commits, and pg_cron
-- calls it again every minute to retry. A notice is sent once (dedupe_key) and
-- Telegram being down never blocks the house.

create extension if not exists pg_net;

create table public.telegram_channels (
  id uuid primary key default gen_random_uuid(),
  casino_id uuid not null references public.casinos(id),
  kind text not null check (kind in ('deposits', 'withdrawals', 'verifications', 'rollover', 'alerts')),
  -- Encrypted by the app (AES-256-GCM). The database never sees the token.
  token_cipher text not null check (length(token_cipher) between 20 and 1000),
  bot_id bigint not null,
  bot_username text not null check (length(bot_username) between 1 and 64),
  link_code text not null check (link_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  chat_id text check (chat_id ~ '^-?[0-9]{1,20}$'),
  chat_title text not null default '' check (length(chat_title) <= 200),
  enabled boolean not null default true,
  last_error text not null default '' check (length(last_error) <= 300),
  failed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (casino_id, kind)
);
create index telegram_channels_bot_idx on public.telegram_channels (bot_id) where chat_id is null;
alter table public.telegram_channels enable row level security;
revoke all on public.telegram_channels from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.telegram_channels to service_role;

create table public.telegram_alert_rules (
  casino_id uuid primary key references public.casinos(id),
  treasury_low_cents bigint not null default 0 check (treasury_low_cents between 0 and 100000000000),
  stale_minutes integer not null default 15 check (stale_minutes between 0 and 1440),
  large_withdrawal_cents bigint not null default 0 check (large_withdrawal_cents between 0 and 100000000),
  treasury_alerted boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.telegram_alert_rules enable row level security;
revoke all on public.telegram_alert_rules from public, anon, authenticated, service_role;
grant select, insert, update on public.telegram_alert_rules to service_role;

create table public.telegram_outbox (
  id bigint generated always as identity primary key,
  casino_id uuid not null references public.casinos(id),
  kind text not null,
  event text not null,
  ref_id uuid,
  extra jsonb not null default '{}',
  dedupe_key text not null unique,
  created_at timestamptz not null default now(),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  sent_at timestamptz,
  gave_up_at timestamptz,
  last_error text not null default ''
);
create index telegram_outbox_due_idx on public.telegram_outbox (next_attempt_at) where sent_at is null and gave_up_at is null;
create index telegram_outbox_done_idx on public.telegram_outbox (created_at) where sent_at is not null or gave_up_at is not null;
alter table public.telegram_outbox enable row level security;
revoke all on public.telegram_outbox from public, anon, authenticated, service_role;

-- Where the database calls the app. Set by the app when an admin saves a channel.
create table public.telegram_dispatch (
  singleton boolean primary key default true check (singleton),
  url text not null check (url ~ '^https?://'),
  secret text not null check (length(secret) >= 32),
  updated_at timestamptz not null default now()
);
alter table public.telegram_dispatch enable row level security;
revoke all on public.telegram_dispatch from public, anon, authenticated, service_role;

create function public.configure_telegram_dispatch(target_url text, target_secret text)
returns void
language sql security definer set search_path = '' as $$
  insert into public.telegram_dispatch (url, secret) values (target_url, target_secret)
  on conflict (singleton) do update set url = excluded.url, secret = excluded.secret, updated_at = now()
  where (telegram_dispatch.url, telegram_dispatch.secret) is distinct from (excluded.url, excluded.secret);
$$;
revoke all on function public.configure_telegram_dispatch(text, text) from public, anon, authenticated, service_role;
grant execute on function public.configure_telegram_dispatch(text, text) to service_role;

create function public.wake_telegram_dispatch()
returns void
language plpgsql security definer set search_path = '' as $$
declare
  target public.telegram_dispatch;
begin
  select * into target from public.telegram_dispatch;
  if not found then return; end if;
  perform net.http_post(
    url := target.url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Authorization', 'Bearer ' || target.secret, 'Content-Type', 'application/json'),
    timeout_milliseconds := 10000
  );
exception when others then
  -- A notice can wait for the next minute; the event that queued it must not fail.
  raise warning 'Telegram dispatch not woken: %', sqlerrm;
end;
$$;
revoke all on function public.wake_telegram_dispatch() from public, anon, authenticated, service_role;

-- Queues a notice when the house has that channel connected. Safe to call twice.
create function public.queue_telegram(target_casino uuid, target_kind text, target_event text, target_ref uuid, target_key text, target_extra jsonb default '{}')
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.telegram_channels
    where casino_id = target_casino and kind = target_kind and chat_id is not null and enabled
  ) then return; end if;
  insert into public.telegram_outbox (casino_id, kind, event, ref_id, extra, dedupe_key)
  values (target_casino, target_kind, target_event, target_ref, coalesce(target_extra, '{}'), target_key)
  on conflict (dedupe_key) do nothing;
end;
$$;
revoke all on function public.queue_telegram(uuid, text, text, uuid, text, jsonb) from public, anon, authenticated, service_role;

create function public.wake_telegram_after_queue()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- One call per statement, and none when every row was a duplicate.
  if exists (select 1 from added) then perform public.wake_telegram_dispatch(); end if;
  return null;
end;
$$;
revoke all on function public.wake_telegram_after_queue() from public, anon, authenticated, service_role;
create trigger wake_telegram_after_queue after insert on public.telegram_outbox
  referencing new table as added
  for each statement execute function public.wake_telegram_after_queue();

-- Events.

create function public.telegram_deposit_event()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not new.is_manual then
      perform public.queue_telegram(new.casino_id, 'deposits', 'deposit_created', new.id, 'deposit:created:' || new.id);
    end if;
  elsif new.status = 'accepted' then
    perform public.queue_telegram(new.casino_id, 'deposits', case when new.is_manual then 'deposit_manual' else 'deposit_accepted' end,
      new.id, 'deposit:accepted:' || new.id);
  elsif new.status = 'rejected' then
    perform public.queue_telegram(new.casino_id, 'deposits', 'deposit_rejected', new.id, 'deposit:rejected:' || new.id);
  end if;
  return null;
end;
$$;
revoke all on function public.telegram_deposit_event() from public, anon, authenticated, service_role;
create trigger telegram_deposit_created after insert on public.deposit_requests
  for each row execute function public.telegram_deposit_event();
create trigger telegram_deposit_decided after update of status on public.deposit_requests
  for each row when (new.status in ('accepted', 'rejected') and old.status is distinct from new.status)
  execute function public.telegram_deposit_event();

create function public.telegram_withdrawal_event()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  large bigint;
begin
  if tg_op = 'INSERT' then
    if new.payout_method = 'manual' then
      perform public.queue_telegram(new.casino_id, 'withdrawals', 'withdrawal_manual', new.id, 'withdrawal:manual:' || new.id);
      return null;
    end if;
    perform public.queue_telegram(new.casino_id, 'withdrawals', 'withdrawal_created', new.id, 'withdrawal:created:' || new.id);
    select large_withdrawal_cents into large from public.telegram_alert_rules where casino_id = new.casino_id;
    if large > 0 and new.requested_cents >= large then
      perform public.queue_telegram(new.casino_id, 'alerts', 'withdrawal_large', new.id, 'alert:large:' || new.id);
    end if;
  elsif new.status = 'accepted' then
    perform public.queue_telegram(new.casino_id, 'withdrawals', 'withdrawal_accepted', new.id, 'withdrawal:accepted:' || new.id);
  elsif new.status = 'rejected' then
    perform public.queue_telegram(new.casino_id, 'withdrawals', 'withdrawal_rejected', new.id, 'withdrawal:rejected:' || new.id);
  end if;
  return null;
end;
$$;
revoke all on function public.telegram_withdrawal_event() from public, anon, authenticated, service_role;
create trigger telegram_withdrawal_created after insert on public.withdrawal_requests
  for each row execute function public.telegram_withdrawal_event();
create trigger telegram_withdrawal_decided after update of status on public.withdrawal_requests
  for each row when (new.status in ('accepted', 'rejected') and old.status is distinct from new.status)
  execute function public.telegram_withdrawal_event();

create function public.telegram_verification_event()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.queue_telegram(new.casino_id, 'verifications', 'verification_submitted', new.id,
    'verification:' || new.id || ':' || extract(epoch from new.verification_submitted_at)::bigint);
  return null;
end;
$$;
revoke all on function public.telegram_verification_event() from public, anon, authenticated, service_role;
create trigger telegram_verification_submitted after update of verification_submitted_at on public.profiles
  for each row when (new.role = 'player' and new.verification_submitted_at is not null
    and new.verification_submitted_at is distinct from old.verification_submitted_at)
  execute function public.telegram_verification_event();

create function public.telegram_rollover_event()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.queue_telegram(new.casino_id, 'rollover', 'rollover_completed', new.id, 'rollover:' || new.id);
  return null;
end;
$$;
revoke all on function public.telegram_rollover_event() from public, anon, authenticated, service_role;
create trigger telegram_rollover_completed after update of status on public.welcome_bonus_grants
  for each row when (new.status = 'completed' and old.status is distinct from 'completed')
  execute function public.telegram_rollover_event();

create function public.telegram_restriction_event()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  blocked text[] := array[]::text[];
  stamp text := extract(epoch from clock_timestamp())::bigint::text;
begin
  if new.permanently_blocked and (tg_op = 'INSERT' or not old.permanently_blocked) then blocked := blocked || 'cuenta'::text; end if;
  if new.deposit_blocked and (tg_op = 'INSERT' or not old.deposit_blocked) then blocked := blocked || 'cargas'::text; end if;
  if new.withdrawal_blocked and (tg_op = 'INSERT' or not old.withdrawal_blocked) then blocked := blocked || 'retiros'::text; end if;
  if cardinality(blocked) > 0 then
    perform public.queue_telegram(new.casino_id, 'alerts', 'player_blocked', new.player_id,
      'alert:blocked:' || new.player_id || ':' || stamp, jsonb_build_object('blocked', blocked, 'actor', new.updated_by));
  end if;
  if new.blocked_ip is not null and (tg_op = 'INSERT' or old.blocked_ip is distinct from new.blocked_ip) then
    perform public.queue_telegram(new.casino_id, 'alerts', 'ip_blocked', new.player_id,
      'alert:ip:' || new.player_id || ':' || stamp, jsonb_build_object('ip', host(new.blocked_ip), 'actor', new.updated_by));
  end if;
  return null;
end;
$$;
revoke all on function public.telegram_restriction_event() from public, anon, authenticated, service_role;
create trigger telegram_restriction_changed after insert or update on public.player_restrictions
  for each row execute function public.telegram_restriction_event();

create function public.telegram_referral_event()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.queue_telegram(new.casino_id, 'alerts', 'referral_waiting', new.id, 'alert:referral:' || new.id);
  return null;
end;
$$;
revoke all on function public.telegram_referral_event() from public, anon, authenticated, service_role;
create trigger telegram_referral_waiting after update of note on public.referrals
  for each row when (new.note = 'Esperando fichas de la casa.' and old.note is distinct from new.note)
  execute function public.telegram_referral_event();

-- Called by the app when a withdrawal fails, because the failed transaction
-- rolls back anything it queued. Raises the alert only for a real mismatch.
create function public.report_wallet_mismatch(target_casino uuid, target_player uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform public.verify_player_wallet(target_casino, target_player);
    return false;
  exception when others then
    if sqlerrm <> 'El saldo guardado no coincide con el historial de fichas.' then raise; end if;
  end;
  perform public.queue_telegram(target_casino, 'alerts', 'wallet_mismatch', target_player,
    'alert:wallet:' || target_player || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24'));
  return true;
end;
$$;
revoke all on function public.report_wallet_mismatch(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.report_wallet_mismatch(uuid, uuid) to service_role;

-- Every minute: stale requests, low treasury, then wake the sender if anything waits.
create function public.telegram_tick()
returns void
language plpgsql security definer set search_path = '' as $$
declare
  house record;
  available numeric;
begin
  for house in
    select r.*, c.id as channel_id from public.telegram_alert_rules r
    join public.telegram_channels c on c.casino_id = r.casino_id and c.kind = 'alerts' and c.chat_id is not null and c.enabled
  loop
    if house.stale_minutes > 0 then
      perform public.queue_telegram(d.casino_id, 'alerts', 'deposit_stale', d.id, 'alert:stale-deposit:' || d.id,
        jsonb_build_object('minutes', house.stale_minutes))
      from public.deposit_requests d
      where d.casino_id = house.casino_id and d.status = 'pending'
        and d.created_at < now() - make_interval(mins => house.stale_minutes) and d.created_at > now() - interval '7 days';
      perform public.queue_telegram(w.casino_id, 'alerts', 'withdrawal_stale', w.id, 'alert:stale-withdrawal:' || w.id,
        jsonb_build_object('minutes', house.stale_minutes))
      from public.withdrawal_requests w
      where w.casino_id = house.casino_id and w.status = 'pending'
        and w.created_at < now() - make_interval(mins => house.stale_minutes) and w.created_at > now() - interval '7 days';
    end if;
    if house.treasury_low_cents > 0 then
      select coalesce(sum(amount_cents), 0) into available from public.house_chip_entries where casino_id = house.casino_id;
      if available < house.treasury_low_cents and not house.treasury_alerted then
        perform public.queue_telegram(house.casino_id, 'alerts', 'treasury_low', null,
          'alert:treasury:' || house.casino_id || ':' || extract(epoch from now())::bigint,
          jsonb_build_object('available_cents', available, 'threshold_cents', house.treasury_low_cents));
        update public.telegram_alert_rules set treasury_alerted = true where casino_id = house.casino_id;
      elsif available >= house.treasury_low_cents and house.treasury_alerted then
        update public.telegram_alert_rules set treasury_alerted = false where casino_id = house.casino_id;
      end if;
    end if;
  end loop;

  delete from public.telegram_outbox where (sent_at is not null or gave_up_at is not null) and created_at < now() - interval '30 days';
  if exists (select 1 from public.telegram_outbox where sent_at is null and gave_up_at is null and next_attempt_at <= now()
    and (locked_until is null or locked_until < now())) then
    perform public.wake_telegram_dispatch();
  end if;
end;
$$;
revoke all on function public.telegram_tick() from public, anon, authenticated, service_role;
select cron.schedule('homebet-telegram-tick', '* * * * *', 'select public.telegram_tick()');

-- What each notice says, read when it is sent so it shows the current names.
create function public.telegram_notice_data(notice public.telegram_outbox)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  data jsonb := jsonb_build_object('house', (select name from public.casinos where id = notice.casino_id)) || notice.extra;
begin
  if notice.event like 'deposit\_%' then
    return data || (
      select jsonb_build_object(
        'number', d.request_number, 'amount_cents', d.requested_cents, 'bonus_cents', d.bonus_cents,
        'bonus', b.name, 'receipt_path', nullif(d.receipt_path, ''), 'reason', d.reason, 'created_at', d.created_at,
        'account', d.deposit_account_snapshot, 'player_number', p.player_number, 'player', p.display_name,
        'reviewer', r.display_name)
      from public.deposit_requests d
      join public.profiles p on p.id = d.player_id
      left join public.deposit_bonuses b on b.id = d.bonus_id
      left join public.profiles r on r.id = d.claimed_by
      where d.id = notice.ref_id);
  elsif notice.event like 'withdrawal\_%' then
    return data || (
      select jsonb_build_object(
        'number', w.request_number, 'amount_cents', w.requested_cents, 'method', w.payout_method,
        'destination', w.destination, 'holder', w.holder_name, 'bank', w.bank_name, 'account', w.account_number,
        'identity', w.payout_identity, 'reason', w.reason, 'created_at', w.created_at,
        'player_number', p.player_number, 'player', p.display_name, 'reviewer', r.display_name)
      from public.withdrawal_requests w
      join public.profiles p on p.id = w.player_id
      left join public.profiles r on r.id = w.claimed_by
      where w.id = notice.ref_id);
  elsif notice.event = 'verification_submitted' then
    return data || (select jsonb_build_object('player_number', p.player_number, 'player', p.display_name, 'ci', p.identity_number)
      from public.profiles p where p.id = notice.ref_id);
  elsif notice.event = 'rollover_completed' then
    return data || (
      select jsonb_build_object('player_number', p.player_number, 'player', p.display_name,
        'amount_cents', g.amount_cents, 'credited_cents', g.credited_cents, 'played_cents', g.played_cents)
      from public.welcome_bonus_grants g join public.profiles p on p.id = g.player_id where g.id = notice.ref_id);
  elsif notice.event = 'referral_waiting' then
    return data || (
      select jsonb_build_object('player_number', referred.player_number, 'player', referred.display_name,
        'referrer_number', referrer.player_number, 'referrer', referrer.display_name,
        'amount_cents', r.referrer_reward_cents + r.referred_reward_cents)
      from public.referrals r
      join public.profiles referred on referred.id = r.referred_id
      join public.profiles referrer on referrer.id = r.referrer_id
      where r.id = notice.ref_id);
  elsif notice.ref_id is not null then
    return data || coalesce((select jsonb_build_object('player_number', p.player_number, 'player', p.display_name,
        'actor_name', (select a.display_name from public.profiles a where a.id = (notice.extra ->> 'actor')::uuid))
      from public.profiles p where p.id = notice.ref_id), '{}');
  end if;
  return data;
end;
$$;
revoke all on function public.telegram_notice_data(public.telegram_outbox) from public, anon, authenticated, service_role;

-- The sender takes a batch; a lock of two minutes keeps two senders apart.
create function public.claim_telegram_notices(batch_size integer)
returns table (id bigint, kind text, event text, attempts integer, data jsonb, token_cipher text, chat_id text, channel_id uuid)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with picked as (
    select o.id from public.telegram_outbox o
    where o.sent_at is null and o.gave_up_at is null and o.next_attempt_at <= now()
      and (o.locked_until is null or o.locked_until < now())
    order by o.next_attempt_at, o.id
    limit least(greatest(batch_size, 1), 100)
    for update skip locked
  ), locked as (
    update public.telegram_outbox o set locked_until = now() + interval '2 minutes', attempts = o.attempts + 1
    from picked where o.id = picked.id
    returning o.*
  )
  select l.id, l.kind, l.event, l.attempts, public.telegram_notice_data(l), c.token_cipher, c.chat_id, c.id
  from locked l
  left join public.telegram_channels c on c.casino_id = l.casino_id and c.kind = l.kind and c.chat_id is not null and c.enabled
  order by l.id;
end;
$$;
revoke all on function public.claim_telegram_notices(integer) from public, anon, authenticated, service_role;
grant execute on function public.claim_telegram_notices(integer) to service_role;

-- outcome: sent, retry (with seconds), skip (channel gone), or fatal (chat unusable).
create function public.finish_telegram_notice(target_id bigint, outcome text, error_text text, retry_seconds integer)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  notice public.telegram_outbox;
  channel public.telegram_channels;
begin
  select * into notice from public.telegram_outbox where id = target_id for update;
  if not found or notice.sent_at is not null then return; end if;
  if outcome = 'sent' then
    update public.telegram_outbox set sent_at = now(), locked_until = null, last_error = '' where id = target_id;
    update public.telegram_channels set last_error = '', failed_at = null
    where casino_id = notice.casino_id and kind = notice.kind and failed_at is not null;
  elsif outcome = 'retry' and notice.attempts < 12 then
    update public.telegram_outbox set locked_until = null, last_error = left(coalesce(error_text, ''), 300),
      next_attempt_at = now() + make_interval(secs => greatest(coalesce(retry_seconds, 0), least(3600, 30 * power(2, notice.attempts - 1)::integer)))
    where id = target_id;
  else
    update public.telegram_outbox set gave_up_at = now(), locked_until = null, last_error = left(coalesce(error_text, ''), 300)
    where id = target_id;
    if outcome in ('fatal', 'retry') then
      update public.telegram_channels set last_error = left(coalesce(error_text, ''), 300), failed_at = coalesce(failed_at, now())
      where casino_id = notice.casino_id and kind = notice.kind
      returning * into channel;
      if found and notice.kind <> 'alerts' then
        perform public.queue_telegram(notice.casino_id, 'alerts', 'channel_failing', null,
          'alert:channel:' || channel.id || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDD'),
          jsonb_build_object('channel', notice.kind, 'error', left(coalesce(error_text, ''), 200)));
      end if;
    end if;
  end if;
end;
$$;
revoke all on function public.finish_telegram_notice(bigint, text, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.finish_telegram_notice(bigint, text, text, integer) to service_role;
