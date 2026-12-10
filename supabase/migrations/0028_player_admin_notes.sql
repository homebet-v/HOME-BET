create table public.player_admin_notes (
  player_id uuid primary key,
  casino_id uuid not null references public.casinos(id),
  note text not null check (char_length(note) <= 1000),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  foreign key (player_id, casino_id) references public.profiles(id, casino_id) on delete cascade
);

alter table public.player_admin_notes enable row level security;
revoke all on public.player_admin_notes from public, anon, authenticated, service_role;
grant select on public.player_admin_notes to authenticated;
create policy player_admin_notes_read on public.player_admin_notes for select to authenticated
  using (public.can_manage_house(casino_id));

create function public.save_player_admin_note(target_casino uuid, target_player uuid, note_text text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_house(target_casino) or char_length(coalesce(note_text, '')) > 1000
    or not exists (
      select 1 from public.profiles p join public.casinos c on c.id = p.casino_id
      where p.id = target_player and p.role = 'player' and p.casino_id = target_casino and c.status = 'active'
    )
  then return false; end if;

  insert into public.player_admin_notes (player_id, casino_id, note, updated_by)
  values (target_player, target_casino, trim(coalesce(note_text, '')), auth.uid())
  on conflict (player_id) do update
  set note = excluded.note, updated_by = excluded.updated_by, updated_at = now()
  where player_admin_notes.casino_id = target_casino;
  return found;
end;
$$;

revoke all on function public.save_player_admin_note(uuid, uuid, text) from public, anon;
grant execute on function public.save_player_admin_note(uuid, uuid, text) to authenticated;

create or replace function public.review_house_player(target_casino uuid, target_player uuid, decision text, reason text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_house(target_casino) or decision is null or decision not in ('verified', 'denied', 'rejected')
    or length(coalesce(reason, '')) > 1000
    or not exists (select 1 from public.casinos where id = target_casino and status = 'active')
  then return false; end if;

  update public.profiles set
    verified_at = case when decision = 'verified' then coalesce(verified_at, now()) end,
    verified_by = case when decision = 'verified' then auth.uid() end,
    verification_decision = case when decision = 'verified' then 'pending' else decision end,
    verification_reason = trim(coalesce(reason, ''))
  where id = target_player and casino_id = target_casino and role = 'player'
    and (decision <> 'verified' or verified_at is not null or
      (verification_submitted_at is not null and verification_decision = 'pending'
        and identity_files ?& array['front','back','selfie']));
  return found;
end;
$$;
