-- What the admin's Telegram page shows to explain a notice that did not arrive:
-- notices waiting for this house, the last error, and how the database's last
-- call to the sender went.
create function public.telegram_queue_status(target_casino uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'pending', (select count(*) from public.telegram_outbox
      where casino_id = target_casino and sent_at is null and gave_up_at is null),
    'oldest_pending_at', (select min(created_at) from public.telegram_outbox
      where casino_id = target_casino and sent_at is null and gave_up_at is null),
    'stuck', exists (select 1 from public.telegram_outbox
      where casino_id = target_casino and sent_at is null and gave_up_at is null and created_at < now() - interval '2 minutes'),
    'last_error', (select last_error from public.telegram_outbox
      where casino_id = target_casino and last_error <> '' order by id desc limit 1),
    'last_sent_at', (select max(sent_at) from public.telegram_outbox where casino_id = target_casino),
    'dispatch_url', (select url from public.telegram_dispatch),
    'last_call', (select jsonb_build_object('status', r.status_code, 'error', r.error_msg, 'at', r.created)
      from net._http_response r order by r.id desc limit 1)
  );
$$;
revoke all on function public.telegram_queue_status(uuid) from public, anon, authenticated, service_role;
grant execute on function public.telegram_queue_status(uuid) to service_role;
