-- Rows "Juegos nuevos" and "Próximamente" on each house's home page.
-- Home marks a game from its sheet in the Taller. Keyed by slug, because a
-- coming game may not be in public.games yet. Each house decides nothing here:
-- a new game shows only where the house has it active, and a coming game only
-- where the house does not have it yet.

create table public.game_showcase (
  slug text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{1,80}$'),
  kind text not null check (kind in ('new', 'soon')),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.game_showcase enable row level security;

create policy game_showcase_select on public.game_showcase
for select to authenticated
using (public.current_role() = 'superadmin');

create policy game_showcase_write on public.game_showcase
for all to authenticated
using (public.current_role() = 'superadmin')
with check (public.current_role() = 'superadmin');

revoke all on public.game_showcase from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.game_showcase to authenticated;
grant select on public.game_showcase to service_role;

-- Each house decides from Apariencia what its home page shows. Everything here is off by default:
--   show_timer: the timer bar under "Juegos nuevos".
--   show_providers: the provider strip above the games (the games page keeps it).
create table public.house_home_settings (
  casino_id uuid primary key references public.casinos (id),
  show_timer boolean not null default false,
  show_providers boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.house_home_settings enable row level security;
revoke all on public.house_home_settings from public, anon, authenticated, service_role;
grant select on public.house_home_settings to authenticated, service_role;

create policy house_home_settings_read on public.house_home_settings
for select to authenticated using (public.can_manage_house(casino_id));

create function public.set_house_home_option(target_casino uuid, home_option text, visible boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if visible is null or home_option is null or home_option not in ('timer', 'providers') then
    raise sqlstate 'PT400' using message = 'Opción inválida';
  end if;
  if not public.can_manage_house(target_casino)
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active') then
    raise sqlstate 'PT403' using message = 'Casa sin acceso';
  end if;
  insert into public.house_home_settings (casino_id, show_timer, show_providers)
  values (target_casino, home_option = 'timer' and visible, home_option = 'providers' and visible)
  on conflict (casino_id) do update set
    show_timer = case when home_option = 'timer' then visible else public.house_home_settings.show_timer end,
    show_providers = case when home_option = 'providers' then visible else public.house_home_settings.show_providers end,
    updated_at = now();
  return true;
end;
$$;

revoke all on function public.set_house_home_option(uuid, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.set_house_home_option(uuid, text, boolean) to authenticated;
