-- How often each paying combination of a slot comes up, set from the Home
-- workshop. Every publish is a new numbered version: the newest one is what the
-- game plays with, for every casa and every bet. Restoring an old table
-- publishes it again as a new version, so the history never changes.
-- The odds are keyed "<symbol>x<count>" and hold "1 in N spins". The app checks
-- them against the game's engine before publishing and again before each spin.

create table public.game_odds_versions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id),
  version integer not null check (version > 0),
  odds jsonb not null check (jsonb_typeof(odds) = 'object'),
  rtp_bps integer not null check (rtp_bps between 8000 and 9800),
  note text not null default '' check (length(note) <= 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (game_id, version)
);
create index game_odds_versions_latest on public.game_odds_versions (game_id, version desc);

alter table public.game_odds_versions enable row level security;
revoke all on public.game_odds_versions from public, anon, authenticated, service_role;
grant select on public.game_odds_versions to authenticated, service_role;
create policy game_odds_versions_home on public.game_odds_versions for select to authenticated
using ((select public.current_role()) = 'superadmin');

create function public.publish_game_odds(target_game uuid, new_odds jsonb, new_rtp integer, new_note text)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  next_version integer;
begin
  if public.current_role() is distinct from 'superadmin' then raise exception 'Operación no autorizada'; end if;
  if new_odds is null or jsonb_typeof(new_odds) <> 'object' or new_rtp is null or new_rtp not between 8000 and 9800
    or (select count(*) from jsonb_object_keys(new_odds)) not between 1 and 200
    or exists (
      select 1 from jsonb_each(new_odds) e
      where e.key !~ '^[0-9]x[0-9]$' or jsonb_typeof(e.value) <> 'number'
        or (e.value)::numeric not between 1 and 100000000
    )
  then raise exception 'La tabla de probabilidades no es válida.'; end if;
  -- One publish at a time per game, so versions stay consecutive.
  perform 1 from public.games where id = target_game for update;
  if not found then raise exception 'Juego no encontrado.'; end if;
  select coalesce(max(version), 0) + 1 into next_version from public.game_odds_versions where game_id = target_game;
  insert into public.game_odds_versions (game_id, version, odds, rtp_bps, note, created_by)
  values (target_game, next_version, new_odds, new_rtp, left(trim(coalesce(new_note, '')), 200), auth.uid());
  return next_version;
end;
$$;
revoke all on function public.publish_game_odds(uuid, jsonb, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.publish_game_odds(uuid, jsonb, integer, text) to authenticated;
