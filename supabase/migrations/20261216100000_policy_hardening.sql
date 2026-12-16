-- Phase 2, task 1: close two permission gaps found in the Phase 1 audit.
--
-- F1: outlets_staff and rules_staff were "for all" policies whose USING let
--     any staff member through. WITH CHECK (owner/manager) does not apply to
--     DELETE, so a cashier could delete every outlet and unused earning rule.
--     They are split into one read policy and owner/manager write policies.
-- F2: merchants_owner_write let an owner change any column, including the
--     subscription plan. A trigger now refuses plan changes made directly by
--     signed-in users; plan changes will go through platform admin (Phase 4).
--
-- Rollback:
--   drop trigger if exists merchants_guard on merchants;
--   drop function if exists merchants_guard();
--   drop policy if exists outlets_read on outlets;
--   drop policy if exists outlets_insert on outlets;
--   drop policy if exists outlets_update on outlets;
--   drop policy if exists outlets_delete on outlets;
--   drop policy if exists rules_insert on earning_rules;
--   drop policy if exists rules_update on earning_rules;
--   drop policy if exists rules_delete on earning_rules;
--   create policy outlets_staff on outlets for all using (is_staff(merchant_id)) with check (is_staff(merchant_id, array['owner','manager']));
--   create policy rules_staff on earning_rules for all using (is_staff(merchant_id)) with check (is_staff(merchant_id, array['owner','manager']));
--   (rolling back re-opens F1 and F2)

-- ------------------------------------------------------------ outlets
drop policy if exists outlets_staff on outlets;
create policy outlets_read on outlets for select using (is_staff(merchant_id));
create policy outlets_insert on outlets for insert
  with check (is_staff(merchant_id, array['owner','manager']));
create policy outlets_update on outlets for update
  using (is_staff(merchant_id, array['owner','manager']))
  with check (is_staff(merchant_id, array['owner','manager']));
create policy outlets_delete on outlets for delete
  using (is_staff(merchant_id, array['owner','manager']));

-- ------------------------------------------------------------ earning rules
-- rules_read (everyone, like a printed card) stays as it is
drop policy if exists rules_staff on earning_rules;
create policy rules_insert on earning_rules for insert
  with check (is_staff(merchant_id, array['owner','manager']));
create policy rules_update on earning_rules for update
  using (is_staff(merchant_id, array['owner','manager']))
  with check (is_staff(merchant_id, array['owner','manager']));
create policy rules_delete on earning_rules for delete
  using (is_staff(merchant_id, array['owner','manager']));

-- ------------------------------------------------------------ merchants
-- Signed-in users (roles authenticated/anon) may not change the plan.
-- SECURITY DEFINER functions run as the table owner and are not affected,
-- so a future platform-admin function can still change it.
create or replace function merchants_guard() returns trigger
language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') and new.plan is distinct from old.plan then
    raise exception 'The subscription plan can''t be changed here.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists merchants_guard on merchants;
create trigger merchants_guard before update on merchants
  for each row execute function merchants_guard();
