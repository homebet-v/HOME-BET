-- Sounds Home assigns to a slot. The player reads the public file.
-- The browser never writes this table. Home uploads through the service role.

create table public.game_sounds (
  slug text primary key,
  music_path text,
  reels_path text,
  win_path text,
  updated_at timestamptz not null default now(),
  constraint game_sounds_slug_chk check (slug ~ '^[a-z][a-z0-9-]{1,48}$' and slug !~ '-$'),
  constraint game_sounds_music_path_chk check (music_path is null or music_path ~ '^[a-z][a-z0-9-]{1,48}/music\.(mp3|ogg|wav|webm|m4a)$'),
  constraint game_sounds_reels_path_chk check (reels_path is null or reels_path ~ '^[a-z][a-z0-9-]{1,48}/reels\.(mp3|ogg|wav|webm|m4a)$'),
  constraint game_sounds_win_path_chk check (win_path is null or win_path ~ '^[a-z][a-z0-9-]{1,48}/win\.(mp3|ogg|wav|webm|m4a)$'),
  constraint game_sounds_music_slug_chk check (music_path is null or music_path like slug || '/music.%'),
  constraint game_sounds_reels_slug_chk check (reels_path is null or reels_path like slug || '/reels.%'),
  constraint game_sounds_win_slug_chk check (win_path is null or win_path like slug || '/win.%')
);

revoke all on public.game_sounds from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.game_sounds to service_role;
alter table public.game_sounds enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'game-sounds',
  'game-sounds',
  true,
  4000000,
  array['audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/webm', 'audio/mp4', 'audio/x-wav', 'audio/wave']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy game_sounds_public_read on storage.objects
for select to anon, authenticated
using (bucket_id = 'game-sounds');
