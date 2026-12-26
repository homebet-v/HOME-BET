-- Keep the installed round rules and grants, expanding only the game allowlist.
do $$
declare
  definition text := pg_get_functiondef('public.apply_house_road_round(uuid,uuid,uuid,uuid,uuid,text,integer,bigint,text,integer)'::regprocedure);
  updated text;
begin
  updated := replace(definition, 'g.slug = ''cruce-dorado''', 'g.slug in (''cruce-dorado'', ''chicken-road-2'')');
  if updated = definition and position('chicken-road-2' in definition) = 0 then
    raise exception 'No se encontró la validación del juego de cruce';
  end if;
  execute updated;
end;
$$;

insert into public.games (slug, name, status)
values ('chicken-road-2', 'Chicken Road 2', 'published')
on conflict (slug) do nothing;

insert into public.game_versions (game_id, version, published_at)
select id, '1.0.0', statement_timestamp() from public.games where slug = 'chicken-road-2'
on conflict (game_id, version) do nothing;

insert into public.casino_games (casino_id, game_id, enabled)
select c.id, g.id, true from public.casinos c
join public.games g on g.slug = 'chicken-road-2'
where c.slug = 'kairobet'
on conflict (casino_id, game_id) do update set enabled = excluded.enabled;
