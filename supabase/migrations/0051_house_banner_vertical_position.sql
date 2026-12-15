create function public.validate_house_banner_vertical_position()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if exists (
    select 1 from jsonb_array_elements(new.banners) as slide
    where slide ? 'liftPx' and (
      jsonb_typeof(slide -> 'liftPx') is distinct from 'number'
      or slide ->> 'liftPx' !~ '^([0-9]|[12][0-9]|3[0-6])$'
    )
  ) then
    raise sqlstate 'PT400' using message = 'La posición del banner debe estar entre 0 y 36 px';
  end if;
  return new;
end;
$$;

revoke all on function public.validate_house_banner_vertical_position() from public, anon, authenticated, service_role;
create trigger validate_house_banner_vertical_position before insert or update of banners on public.house_lobby_banner_settings
for each row execute function public.validate_house_banner_vertical_position();
