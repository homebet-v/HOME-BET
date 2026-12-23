-- Reusable bank artwork belongs to its house. Existing custom account cards
-- become library entries without changing the account or stored image.
create table public.house_bank_cards (
  id uuid primary key default gen_random_uuid(),
  casino_id uuid not null references public.casinos(id),
  bank_name text not null check (length(trim(bank_name)) between 2 and 60),
  image_path text not null,
  created_at timestamptz not null default now(),
  unique(casino_id,image_path)
);
alter table public.house_bank_cards enable row level security;
revoke all on public.house_bank_cards from public, anon, authenticated, service_role;
grant select on public.house_bank_cards to authenticated, service_role;
create policy house_bank_cards_read on public.house_bank_cards for select to authenticated
  using (public.can_manage_house(casino_id));

insert into public.house_bank_cards(casino_id,bank_name,image_path)
select distinct on (casino_id,card_image_path) casino_id,bank_name,card_image_path
from public.house_deposit_accounts where card_image_path is not null
order by casino_id,card_image_path,created_at,id;

create function public.add_house_bank_card(target_casino uuid, actor_id uuid, bank text, asset text)
returns void language plpgsql security definer set search_path = '' as $$
declare cleaned_bank text := trim(regexp_replace(coalesce(bank,''),'\s+',' ','g'));
begin
  if length(cleaned_bank) not between 2 and 60 or asset is null
    or asset !~ ('^' || target_casino::text || '/deposit-accounts/[0-9a-f-]{36}\.(jpg|png|webp)$')
    or not exists(select 1 from storage.objects where bucket_id='house-banners' and name=asset)
    or not exists (
      select 1 from public.profiles p join public.casinos c on c.id=target_casino and c.status='active'
      where p.id=actor_id and (p.role='superadmin' or (p.role='casino_admin' and p.casino_id=c.id))
    ) then raise exception 'Operation not authorized'; end if;
  insert into public.house_bank_cards(casino_id,bank_name,image_path) values(target_casino,cleaned_bank,asset);
  perform public.write_house_panel_activity(target_casino,actor_id,'settings','deposit_account_saved',null);
end;
$$;
revoke all on function public.add_house_bank_card(uuid,uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.add_house_bank_card(uuid,uuid,text,text) to service_role;
