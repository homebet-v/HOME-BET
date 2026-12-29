-- Keep wallet locks, jackpot eligibility and in-progress rounds intact.
do $migration$
declare
  original text;
  updated text;
  routine regprocedure;
begin
  original := pg_get_functiondef('public.settle_house_slot(uuid,uuid,uuid,uuid,uuid,bigint,bigint,integer,bigint,integer,bigint,integer,bigint,jsonb)'::regprocedure);
  updated := replace(original, $old$  if exists (select 1 from public.games where id = target_game and slug = 'olympus-gold-ii') then
    allowed_stakes := array[50000, 100000, 500000, 1000000, 2500000, 5000000, 10000000];
  elsif exists (select 1 from public.games where id = target_game and slug in ('clover-fest', 'buffalo-thunder-ii')) then
    allowed_stakes := array[50000, 100000, 200000, 500000, 1000000, 2000000, 5000000, 7500000, 10000000];
  elsif exists (
    select 1 from public.games where id = target_game and slug in (
      'bufon-de-onix', 'jokers-2', 'jokers-swells-hot', 'jokers-swells-cash',
      'jokers-swells-winter', 'jokers-swells-midnight'
    )
  ) then
    allowed_stakes := array[50000, 100000, 200000, 500000, 1000000, 2000000, 5000000, 7500000, 10000000];
    is_jokers := true;
  end if;$old$, $new$  if exists (
    select 1 from public.games where id = target_game and slug in (
      'jokers-swells-cash', 'bufon-de-onix', 'chilli-heat', 'jokers-2', 'rabbit-fortune',
      'olympus-gold-ii', 'jokers-swells-hot', 'pinata', 'tiger-fortune',
      'clover-fest', 'hiphop-panda', 'snake-fortune', 'jokers-swells-winter',
      'jokers-swells-midnight', 'buffalo-thunder-ii', 'caravana-solar', 'pharaohs-vault',
      'golden-sevens', 'diamond-fever', 'wild-west-gold', 'royal-flush',
      'dragon-fortune', 'guardian-jade', 'jungle-riches', 'aurora-glacial'
    )
  ) then
    allowed_stakes := array[50000, 100000, 200000, 500000, 1000000, 2000000, 5000000, 7500000, 10000000];
  end if;
  if state.free_spins > 0 and state.feature_bet_cents = 2500000 and exists (
    select 1 from public.games where id = target_game and slug = 'olympus-gold-ii'
  ) then
    allowed_stakes := array_append(allowed_stakes, state.feature_bet_cents);
  end if;
  if exists (
    select 1 from public.games where id = target_game and slug in (
      'bufon-de-onix', 'jokers-2', 'jokers-swells-hot', 'jokers-swells-cash',
      'jokers-swells-winter', 'jokers-swells-midnight'
    )
  ) then
    is_jokers := true;
  end if;$new$);
  if updated = original then
    raise exception 'No se encontró la escala anterior de tragamonedas';
  end if;
  execute updated;

  foreach routine in array array[
    'public.apply_house_mines_round(uuid,uuid,uuid,uuid,uuid,integer,jsonb)'::regprocedure,
    'public.apply_house_road_round(uuid,uuid,uuid,uuid,uuid,text,integer,bigint,text,integer)'::regprocedure,
    'public.settle_house_dice(uuid,uuid,uuid,uuid,uuid,bigint,text,integer,integer)'::regprocedure
  ] loop
    original := pg_get_functiondef(routine);
    updated := replace(original,
      'not in (50000, 100000, 250000, 500000, 750000, 1000000, 2000000, 5000000, 10000000)',
      'not in (50000, 100000, 200000, 500000, 1000000, 2000000, 5000000, 7500000, 10000000)');
    updated := replace(updated,
      'not in (50000,100000,250000,500000,750000,1000000,2000000,5000000,10000000)',
      'not in (50000, 100000, 200000, 500000, 1000000, 2000000, 5000000, 7500000, 10000000)');
    if updated = original then
      raise exception 'No se encontró la escala anterior de %', routine;
    end if;
    execute updated;
  end loop;
end;
$migration$;
