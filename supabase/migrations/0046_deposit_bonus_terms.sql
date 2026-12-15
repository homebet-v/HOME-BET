alter table public.deposit_bonuses
  add column terms_text text not null default '',
  add constraint deposit_bonus_terms_length check (char_length(terms_text) <= 3000);

grant update (terms_text) on public.deposit_bonuses to authenticated;
