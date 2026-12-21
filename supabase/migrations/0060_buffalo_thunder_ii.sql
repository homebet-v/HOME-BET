-- Kairo plays Buffalo Thunder on the 5×3 engine and keeps the same cover.
insert into public.games (slug, name, status)
values ('buffalo-thunder-ii', 'Buffalo Thunder II', 'published')
on conflict (slug) do update
set name = excluded.name,
    status = excluded.status;

insert into public.game_versions (game_id, version, published_at)
select g.id, '2.0.0-demo', statement_timestamp()
from public.games g
where g.slug = 'buffalo-thunder-ii'
on conflict (game_id, version) do update
set published_at = coalesce(public.game_versions.published_at, excluded.published_at);

insert into public.casino_games (casino_id, game_id, enabled)
select c.id, g.id, true
from public.casinos c
join public.games g on g.slug = 'buffalo-thunder-ii'
where c.slug = 'kairobet'
on conflict (casino_id, game_id) do update
set enabled = excluded.enabled;

update public.casino_games cg
set enabled = false
from public.casinos c, public.games g
where cg.casino_id = c.id
  and cg.game_id = g.id
  and c.slug = 'kairobet'
  and g.slug = 'buffalo-thunder';
