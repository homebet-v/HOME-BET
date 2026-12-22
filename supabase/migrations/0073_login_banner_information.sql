alter table public.house_login_banner_settings
  add column info_text text not null default '' check (char_length(info_text) <= 3000);

create function public.publish_house_login_banner_details(target_casino uuid, asset text, replace_asset boolean, info text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_house(target_casino)
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active') then
    raise sqlstate 'PT403' using message = 'Casa sin acceso';
  end if;
  if replace_asset is null or info is null or char_length(info) > 3000 then
    raise sqlstate 'PT400' using message = 'Información inválida';
  end if;

  if replace_asset then
    if asset is null then
      delete from public.house_login_banner_settings where casino_id = target_casino;
    else
      if asset !~ ('^' || target_casino::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$')
        or not exists (select 1 from storage.objects o where o.bucket_id = 'house-banners' and o.name = asset) then
        raise sqlstate 'PT400' using message = 'Imagen de banner inválida';
      end if;
      insert into public.house_login_banner_settings(casino_id, image_path, info_text) values (target_casino, asset, info)
      on conflict (casino_id) do update set image_path = excluded.image_path, info_text = excluded.info_text;
    end if;
  else
    update public.house_login_banner_settings set info_text = info where casino_id = target_casino;
    if not found then return false; end if;
  end if;
  return true;
end;
$$;
revoke all on function public.publish_house_login_banner_details(uuid,text,boolean,text) from public, anon, authenticated, service_role;
grant execute on function public.publish_house_login_banner_details(uuid,text,boolean,text) to authenticated;
