alter table public.deposit_bonuses
  add column card_design jsonb not null default '{}'::jsonb,
  add column card_image_path text,
  add column card_version uuid,
  add constraint deposit_bonus_card_design_check check (
    jsonb_typeof(card_design) = 'object' and octet_length(card_design::text) <= 2048
  ),
  add constraint deposit_bonus_card_image_check check (
    card_image_path is null or card_image_path ~ (
      '^' || casino_id::text || '/bonuses/' || id::text
      || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$'
    )
  );

grant update (card_design, card_image_path, card_version) on public.deposit_bonuses to authenticated;
create policy bonus_card_update on public.deposit_bonuses for update to authenticated
using (public.can_manage_house(casino_id) and exists (
  select 1 from public.casinos c where c.id = deposit_bonuses.casino_id and c.status = 'active'
))
with check (public.can_manage_house(casino_id) and exists (
  select 1 from public.casinos c where c.id = deposit_bonuses.casino_id and c.status = 'active'
));
