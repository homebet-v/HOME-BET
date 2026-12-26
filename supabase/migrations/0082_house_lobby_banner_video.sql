update storage.buckets
set file_size_limit = 12582912,
    allowed_mime_types = array['image/jpeg','image/png','image/webp','video/mp4','video/webm']
where id = 'house-banners';

create or replace function public.publish_house_lobby_banners(target_casino uuid, expected_version uuid, slides jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  slide jsonb;
  asset text;
  saved_version uuid;
begin
  if not public.can_manage_house(target_casino)
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active') then
    raise sqlstate 'PT403' using message = 'Casa sin acceso';
  end if;

  if jsonb_typeof(slides) is distinct from 'array' or octet_length(slides::text) > 5000 then
    raise sqlstate 'PT400' using message = 'Banners inválidos';
  end if;
  if jsonb_array_length(slides) > 5 or
    (select count(distinct item ->> 'id') from jsonb_array_elements(slides) item) <> jsonb_array_length(slides) then
    raise sqlstate 'PT400' using message = 'Banners inválidos';
  end if;

  for slide in select value from jsonb_array_elements(slides) loop
    if jsonb_typeof(slide) is distinct from 'object'
      or jsonb_typeof(slide -> 'id') is distinct from 'string'
      or slide ->> 'id' !~ '^[a-z0-9][a-z0-9-]{0,71}$'
      or jsonb_typeof(slide -> 'alt') is distinct from 'string'
      or length(slide ->> 'alt') > 100
      or (slide ? 'path' and jsonb_typeof(slide -> 'path') is distinct from 'string')
      or (slide ? 'videoPath' and jsonb_typeof(slide -> 'videoPath') is distinct from 'string') then
      raise sqlstate 'PT400' using message = 'Banner inválido';
    end if;
    asset := slide ->> 'path';
    if asset is not null and (
      asset !~ ('^' || target_casino::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$')
      or not exists (select 1 from storage.objects o where o.bucket_id = 'house-banners' and o.name = asset)
    ) then
      raise sqlstate 'PT400' using message = 'Imagen de banner inválida';
    end if;
    asset := slide ->> 'videoPath';
    if asset is not null and (
      asset !~ ('^' || target_casino::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(mp4|webm)$')
      or not exists (select 1 from storage.objects o where o.bucket_id = 'house-banners' and o.name = asset)
    ) then
      raise sqlstate 'PT400' using message = 'Video de banner inválido';
    end if;
  end loop;

  if expected_version is null then
    insert into public.house_lobby_banner_settings (casino_id, banners) values (target_casino, slides)
    on conflict (casino_id) do nothing returning version into saved_version;
  else
    update public.house_lobby_banner_settings set banners = slides, version = gen_random_uuid()
    where casino_id = target_casino and version = expected_version returning version into saved_version;
  end if;

  if saved_version is not null then
    perform public.write_house_panel_activity(target_casino, auth.uid(), 'settings', 'lobby_banners_published',
      null, null, concat(jsonb_array_length(slides), ' banners'));
  end if;
  return saved_version;
end;
$$;
