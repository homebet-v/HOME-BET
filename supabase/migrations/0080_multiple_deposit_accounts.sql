-- Keep existing accounts and add independent account identities per house.
alter table public.house_deposit_accounts
  add column id uuid not null default gen_random_uuid(),
  add column enabled boolean not null default true,
  add column created_at timestamptz not null default now(),
  add column card_image_path text,
  drop constraint house_deposit_accounts_pkey,
  add primary key(id),
  add constraint house_deposit_accounts_house_id_key unique(id,casino_id);
create index house_deposit_accounts_house_order on public.house_deposit_accounts(casino_id,created_at,id);

alter policy deposit_accounts_read on public.house_deposit_accounts using (
  public.can_manage_house(casino_id)
  or (enabled and (select public.current_role())='player' and casino_id=(select public.current_casino_id()))
);

alter table public.deposit_requests
  add column deposit_account_id uuid,
  add column deposit_account_snapshot jsonb,
  add foreign key(deposit_account_id,casino_id) references public.house_deposit_accounts(id,casino_id);

create function public.save_house_deposit_account(
  target_casino uuid, actor_id uuid, holder text, identity text, payout_alias text, bank text,
  target_account uuid, is_enabled boolean, card_asset text, replace_asset boolean
) returns void language plpgsql security definer set search_path = '' as $$
declare
  cleaned_holder text := trim(regexp_replace(coalesce(holder, ''), '\s+', ' ', 'g'));
  cleaned_identity text := regexp_replace(coalesce(identity, ''), '[^0-9]', '', 'g');
  cleaned_alias text := trim(regexp_replace(coalesce(payout_alias, ''), '\s+', ' ', 'g'));
  cleaned_bank text := trim(regexp_replace(coalesce(bank, ''), '\s+', ' ', 'g'));
begin
  if target_casino is null or actor_id is null or is_enabled is null or replace_asset is null
    or length(cleaned_holder) not between 2 and 80 or cleaned_identity !~ '^[0-9]{4,12}$'
    or length(cleaned_alias) not between 3 and 40 or length(cleaned_bank) not between 2 and 60
    or not exists (
      select 1 from public.profiles p join public.casinos c on c.id=target_casino and c.status='active'
      where p.id=actor_id and (p.role='superadmin' or (p.role='casino_admin' and p.casino_id=c.id))
    ) then raise exception 'Operation not authorized'; end if;
  if card_asset is not null and (
    card_asset !~ ('^' || target_casino::text || '/deposit-accounts/[0-9a-f-]{36}\.(jpg|png|webp)$')
    or not exists(select 1 from storage.objects where bucket_id='house-banners' and name=card_asset)
  ) then raise exception 'Invalid account artwork'; end if;

  if target_account is null then
    insert into public.house_deposit_accounts(casino_id,holder_name,identity_number,alias,bank_name,enabled,card_image_path)
      values(target_casino,cleaned_holder,cleaned_identity,cleaned_alias,cleaned_bank,is_enabled,card_asset);
  else
    update public.house_deposit_accounts
      set holder_name=cleaned_holder,identity_number=cleaned_identity,alias=cleaned_alias,bank_name=cleaned_bank,
        enabled=is_enabled,card_image_path=case when replace_asset then card_asset else card_image_path end,updated_at=now()
      where id=target_account and casino_id=target_casino;
    if not found then raise exception 'Account not found'; end if;
  end if;
  perform public.write_house_panel_activity(target_casino,actor_id,'settings','deposit_account_saved',null);
end;
$$;
revoke all on function public.save_house_deposit_account(uuid,uuid,text,text,text,text,uuid,boolean,text,boolean) from public, anon, authenticated, service_role;
grant execute on function public.save_house_deposit_account(uuid,uuid,text,text,text,text,uuid,boolean,text,boolean) to service_role;

-- Compatibility for clients still editing the previous single-account form.
create or replace function public.save_house_deposit_account(
  target_casino uuid, actor_id uuid, holder text, identity text, payout_alias text, bank text
) returns void language plpgsql security definer set search_path = '' as $$
declare account_id uuid;
begin
  select id into account_id from public.house_deposit_accounts where casino_id=target_casino
    order by created_at,id limit 1;
  perform public.save_house_deposit_account(target_casino,actor_id,holder,identity,payout_alias,bank,account_id,true,null,false);
end;
$$;

-- Keep the account chosen for a transfer even if the house later edits or
-- disables it. A transfer started before deactivation can still be reported.
create function public.submit_player_deposit(
  target_casino uuid, target_player uuid, target_id uuid, requested_amount bigint, receipt text, bonus uuid, destination_account uuid
) returns void language plpgsql security invoker set search_path = '' as $$
declare destination public.house_deposit_accounts;
begin
  select * into destination from public.house_deposit_accounts
    where casino_id=target_casino and id=destination_account for share;
  if not found then raise exception 'Invalid deposit account'; end if;
  perform public.submit_player_deposit(target_casino,target_player,target_id,requested_amount,receipt,bonus);
  update public.deposit_requests set deposit_account_id=destination.id,
    deposit_account_snapshot=jsonb_build_object('holderName',destination.holder_name,'identityNumber',destination.identity_number,
      'alias',destination.alias,'bankName',destination.bank_name)
    where id=target_id and casino_id=target_casino and player_id=target_player;
end;
$$;
revoke all on function public.submit_player_deposit(uuid,uuid,uuid,bigint,text,uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.submit_player_deposit(uuid,uuid,uuid,bigint,text,uuid,uuid) to service_role;
