create or replace function public.review_house_player(target_casino uuid, target_player uuid, decision text, reason text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  photo_folder text := target_casino::text || '/' || target_player::text || '/identity/';
begin
  if not public.can_manage_house(target_casino) or decision is null or decision not in ('verified', 'denied', 'rejected')
    or length(coalesce(reason, '')) > 1000
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active')
  then return false; end if;

  update public.profiles set
    verified_at = case when decision = 'verified' then coalesce(verified_at, now()) end,
    verified_by = case when decision = 'verified' then auth.uid() end,
    verification_decision = case when decision = 'verified' then 'pending' else decision end,
    verification_reason = trim(coalesce(reason, ''))
  where id = target_player and casino_id = target_casino and role = 'player'
    and (decision <> 'verified' or verified_at is not null or (
      verification_submitted_at is not null
      and starts_with(identity_files ->> 'front', photo_folder)
      and starts_with(identity_files ->> 'back', photo_folder)
      and starts_with(identity_files ->> 'selfie', photo_folder)
    ));
  return found;
end;
$$;
