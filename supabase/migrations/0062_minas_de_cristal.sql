-- Replace the Minas placeholder with the playable engine and enable Kairobet.
insert into public.games (slug, name, status)
values ('minas', 'Minas de Cristal', 'published')
on conflict (slug) do update
set name = excluded.name,
    status = excluded.status;

insert into public.game_versions (game_id, version, published_at)
select g.id, '1.0.0', statement_timestamp()
from public.games g
where g.slug = 'minas'
on conflict (game_id, version) do update
set published_at = coalesce(public.game_versions.published_at, excluded.published_at);

insert into public.casino_games (casino_id, game_id, enabled)
select c.id, g.id, true
from public.casinos c
join public.games g on g.slug = 'minas'
where c.slug = 'kairobet'
on conflict (casino_id, game_id) do update
set enabled = excluded.enabled;
