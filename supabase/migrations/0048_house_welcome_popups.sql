create table public.house_welcome_popups (
  id uuid primary key,
  casino_id uuid not null references public.casinos(id),
  version uuid not null default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  image_alt text not null default '' check (length(image_alt) <= 500),
  image_path text not null check (image_path ~ ('^' || casino_id::text || '/welcome/' || id::text ||
    '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$')),
  enabled boolean not null default false,
  frequency text not null default 'once' check (frequency in ('once', 'login')),
  priority integer not null default 0 check (priority between 0 and 100),
  starts_at timestamp,
  ends_at timestamp,
  created_at timestamptz not null default now(),
  unique (casino_id, id),
  check ((starts_at is null or isfinite(starts_at)) and (ends_at is null or isfinite(ends_at))
    and (starts_at is null or ends_at is null or ends_at > starts_at))
);
create index house_welcome_popups_order on public.house_welcome_popups (casino_id, priority desc, created_at desc, id desc);
alter table public.house_welcome_popups enable row level security;
revoke all on public.house_welcome_popups from public, anon, authenticated, service_role;
grant select, insert on public.house_welcome_popups to authenticated;
grant update (version, name, image_alt, image_path, enabled, frequency, priority, starts_at, ends_at)
  on public.house_welcome_popups to authenticated;
create policy house_welcome_popup_read on public.house_welcome_popups for select to authenticated
using (public.can_manage_house(casino_id));
create policy house_welcome_popup_create on public.house_welcome_popups for insert to authenticated
with check (public.can_manage_house(casino_id) and exists (
  select 1 from public.casinos c where c.id = casino_id and c.status = 'active'
));
create policy house_welcome_popup_update on public.house_welcome_popups for update to authenticated
using (public.can_manage_house(casino_id) and exists (
  select 1 from public.casinos c where c.id = casino_id and c.status = 'active'
))
with check (public.can_manage_house(casino_id) and exists (
  select 1 from public.casinos c where c.id = casino_id and c.status = 'active'
));

create table public.house_welcome_popup_views (
  casino_id uuid not null,
  player_id uuid not null,
  session_id uuid not null,
  popup_id uuid not null,
  primary key (casino_id, player_id, session_id),
  foreign key (casino_id, popup_id) references public.house_welcome_popups(casino_id, id) on delete cascade,
  foreign key (player_id, casino_id) references public.profiles(id, casino_id) on delete cascade
);
create index house_welcome_popup_views_player on public.house_welcome_popup_views (casino_id, player_id, popup_id);
alter table public.house_welcome_popup_views enable row level security;
revoke all on public.house_welcome_popup_views from public, anon, authenticated, service_role;

create function public.next_house_welcome_popup(house uuid)
returns table (id uuid, version uuid, image_path text, image_alt text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.version, p.image_path, p.image_alt
  from public.house_welcome_popups p
  join public.casinos c on c.id = p.casino_id and c.status = 'active'
  join public.profiles player on player.id = auth.uid() and player.casino_id = c.id and player.role = 'player'
  where p.casino_id = house and p.enabled and auth.jwt() ->> 'session_id' is not null
    and (p.starts_at is null or p.starts_at <= (now() at time zone 'America/Asuncion'))
    and (p.ends_at is null or p.ends_at > (now() at time zone 'America/Asuncion'))
    and not exists (
      select 1 from public.house_welcome_popup_views v where v.casino_id = c.id and v.player_id = player.id
        and v.session_id = (auth.jwt() ->> 'session_id')::uuid
    )
    and (p.frequency = 'login' or not exists (
      select 1 from public.house_welcome_popup_views v
      where v.casino_id = c.id and v.player_id = player.id and v.popup_id = p.id
    ))
  order by p.priority desc, p.created_at desc, p.id desc
  limit 1;
$$;

create function public.claim_house_welcome_popup(house uuid, popup uuid, expected_version uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return false; end if;

  -- Serialize competing tabs and logins for the same player before rechecking eligibility.
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 614));
  insert into public.house_welcome_popup_views (casino_id, player_id, session_id, popup_id)
  select house, auth.uid(), (auth.jwt() ->> 'session_id')::uuid, p.id
  from public.next_house_welcome_popup(house) p where p.id = popup and p.version = expected_version
  on conflict do nothing;
  return found;
end;
$$;
revoke all on function public.next_house_welcome_popup(uuid), public.claim_house_welcome_popup(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.next_house_welcome_popup(uuid), public.claim_house_welcome_popup(uuid, uuid, uuid)
  to authenticated;

create function public.track_house_welcome_popup()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  action text;
begin
  if tg_op = 'INSERT' then
    action := case when new.enabled then 'welcome_popup_created_active' else 'welcome_popup_created' end;
  elsif new.enabled is distinct from old.enabled then
    action := case when new.enabled then 'welcome_popup_enabled' else 'welcome_popup_disabled' end;
  else
    action := 'welcome_popup_updated';
  end if;
  perform public.write_house_panel_activity(new.casino_id, auth.uid(), 'settings', action, new.id,
    null, null, clock_timestamp(), new.name);
  return new;
end;
$$;
revoke all on function public.track_house_welcome_popup() from public, anon, authenticated, service_role;
create trigger panel_activity_welcome_popup after insert or update on public.house_welcome_popups
for each row execute function public.track_house_welcome_popup();
