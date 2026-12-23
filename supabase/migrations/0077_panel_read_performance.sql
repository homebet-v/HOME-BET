-- Evaluate request-scoped identity once per statement instead of looking up
-- the same profile for every ledger entry or game round. RLS stays enabled.
alter policy profiles_select on public.profiles using (
  id = (select auth.uid())
  or (select public.current_role()) = 'superadmin'
  or ((select public.current_role()) = 'casino_admin' and casino_id = (select public.current_casino_id()))
);

alter policy game_rounds_select on public.game_rounds using (
  (select public.current_role()) = 'superadmin'
  or ((select public.current_role()) = 'casino_admin' and casino_id = (select public.current_casino_id()))
  or player_id = (select auth.uid())
);

alter policy ledger_entries_select on public.ledger_entries using (
  (select public.current_role()) = 'superadmin'
  or ((select public.current_role()) = 'casino_admin' and casino_id = (select public.current_casino_id()))
  or player_id = (select auth.uid())
);

-- The existing cashier permission requires an active internal cashier in the
-- caller's own casino and a valid session. Reuse that check for the query.
alter policy cashier_players_read on public.profiles using (
  role = 'player'
  and casino_id = (select public.current_casino_id())
  and (select public.cashier_can_operate(public.current_casino_id()))
);

alter policy cashier_ledger_read on public.ledger_entries using (
  casino_id = (select public.current_casino_id())
  and (select public.cashier_can_operate(public.current_casino_id()))
);

alter policy cashier_rounds_read on public.game_rounds using (
  casino_id = (select public.current_casino_id())
  and (select public.cashier_can_operate(public.current_casino_id()))
);
