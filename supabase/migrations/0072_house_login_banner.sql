create table public.house_login_banner_settings (
  casino_id uuid primary key references public.casinos(id),
  image_path text not null check (
    image_path ~ ( '^' || casino_id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$' )
  )
);
alter table public.house_login_banner_settings enable row level security;
revoke all on public.house_login_banner_settings from public, anon, authenticated, service_role;
grant select on public.house_login_banner_settings to authenticated, service_role;
create policy house_login_banner_read on public.house_login_banner_settings
  for select to authenticated using (public.can_manage_house(casino_id));

create function public.publish_house_login_banner(target_casino uuid, asset text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_house(target_casino)
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active') then
    raise sqlstate 'PT403' using message = 'Casa sin acceso';
  end if;

  if asset is null then
    delete from public.house_login_banner_settings where casino_id = target_casino;
  else
    if asset !~ ('^' || target_casino::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$')
      or not exists (select 1 from storage.objects o where o.bucket_id = 'house-banners' and o.name = asset) then
      raise sqlstate 'PT400' using message = 'Imagen de banner inválida';
    end if;
    insert into public.house_login_banner_settings(casino_id, image_path) values (target_casino, asset)
    on conflict (casino_id) do update set image_path = excluded.image_path;
  end if;
  return true;
end;
$$;

revoke all on function public.publish_house_login_banner(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.publish_house_login_banner(uuid,text) to authenticated;
