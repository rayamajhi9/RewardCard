-- Platform owners can change what each plan allows (outlets, staff, members,
-- bills a month, full history) from /admin/plans.
--
-- admin_save_plan(code, ...): RewardCard owners only, reason required, audited
--   in platform_audit_log ('billing.plan') with the old and new values.
-- Limits are read live by entitlements() and plan_limit_check(), so a change
-- applies at once to every shop on that plan. Lowering a limit never removes
-- anything: shops over the new limit keep what they have and can't add more.
-- The three plans (free, growth, plus) stay; this changes their limits only.
--
-- Rollback: drop function if exists admin_save_plan(text, int, int, int, int, boolean, text);

create or replace function admin_save_plan(p_code text, p_max_outlets int, p_max_staff int, p_max_members int,
                                           p_max_bills_month int, p_full_history boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare old plans; new plans; why text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not is_platform_admin('owner') then
    raise exception 'Only RewardCard owners can change plans.' using errcode = '42501';
  end if;
  select * into old from plans where code = p_code for update;
  if not found then raise exception 'That plan doesn''t exist.'; end if;
  if coalesce(p_max_outlets, 1) < 1 or coalesce(p_max_staff, 1) < 1 or coalesce(p_max_members, 1) < 1
     or coalesce(p_max_bills_month, 1) < 1 then
    raise exception 'Each limit must be at least 1, or empty for no limit.';
  end if;
  if p_max_staff is not null and p_max_staff < 2 and p_code <> 'free' then
    raise exception 'A paid plan must allow at least 2 staff members.';
  end if;
  if why is null then raise exception 'Give a reason. It is kept in the audit log.'; end if;
  update plans set max_outlets = p_max_outlets, max_staff = p_max_staff, max_members = p_max_members,
                   max_bills_month = p_max_bills_month, full_history = coalesce(p_full_history, old.full_history)
   where code = p_code
  returning * into new;
  insert into platform_audit_log (actor, actor_email, action, reason, before, after)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'billing.plan', why,
          to_jsonb(old), to_jsonb(new));
  return to_jsonb(new);
end $$;
revoke all on function admin_save_plan(text, int, int, int, int, boolean, text) from public, anon;
grant execute on function admin_save_plan(text, int, int, int, int, boolean, text) to authenticated;
