-- Platform super-admin (plan: docs/implementation/platform-admin-plan.md, approved 2026-12-16).
--
-- platform_admins: RewardCard's own team. owner = everything, support = read only.
--   No client policies: only the functions below read or write it. The first
--   owner is inserted by hand in the SQL Editor (see the PR), so no code path can
--   create the first admin.
-- platform_audit_log: append-only record of every admin action.
-- admin_* functions: directory, shop detail, status changes, audit, admin list.
-- staff_status_note(m): the latest suspension reason, for that shop's own staff.
--
-- Admins see shop-level facts and staff; never customer names, contacts or ledger rows.
--
-- Rollback (no existing table changes; merchants.status changes are in the audit log):
--   drop function if exists staff_status_note(uuid), admin_list_admins(), admin_revoke(uuid),
--     admin_grant(text, text), admin_audit(uuid, int, int), admin_set_merchant_status(uuid, text, text),
--     admin_merchant(uuid), admin_merchants(text, text, int, int), is_platform_admin(text);
--   drop table if exists platform_audit_log, platform_admins;
--   drop function if exists platform_audit_log_append_only();

create table if not exists platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  role       text not null check (role in ('owner', 'support')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
alter table platform_admins enable row level security;
revoke all on platform_admins from anon, authenticated;

create table if not exists platform_audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  -- plain ids plus an email snapshot, so the log never blocks deleting an account
  actor       uuid not null,
  actor_email text,
  action      text not null,
  merchant_id uuid references merchants(id),
  target_user uuid,
  target_email text,
  reason      text,
  before      jsonb,
  after       jsonb
);
create index if not exists platform_audit_log_merchant on platform_audit_log (merchant_id, at desc);
alter table platform_audit_log enable row level security;
revoke all on platform_audit_log from anon, authenticated;

create or replace function platform_audit_log_append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'The platform audit log can''t be changed.' using errcode = '42501';
end $$;
revoke all on function platform_audit_log_append_only() from public, anon, authenticated;
drop trigger if exists platform_audit_log_append_only on platform_audit_log;
create trigger platform_audit_log_append_only before update or delete on platform_audit_log
  for each row execute function platform_audit_log_append_only();
drop trigger if exists platform_audit_log_no_truncate on platform_audit_log;
create trigger platform_audit_log_no_truncate before truncate on platform_audit_log
  for each statement execute function platform_audit_log_append_only();

-- p_role null = any admin; 'owner' = owners only
create or replace function is_platform_admin(p_role text default null) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from platform_admins
     where user_id = auth.uid() and (p_role is null or role = p_role)
  );
$$;

create or replace function admin_merchants(p_search text default null, p_status text default null,
                                           p_limit int default 50, p_offset int default 0)
returns table (id uuid, name text, slug text, status text, plan text, country text, currency char(3),
               created_at timestamptz, owner_email text, members bigint, staff bigint, outlets bigint,
               bills_30d bigint, total bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare q text := replace(replace(replace(nullif(trim(coalesce(p_search, '')), ''), '\', '\\'), '%', '\%'), '_', '\_');
begin
  if not is_platform_admin() then raise exception 'Only RewardCard admins can see this.' using errcode = '42501'; end if;
  return query
  with list as (
    select m.* from merchants m
     where (p_status is null or m.status = p_status)
       and (q is null or m.name ilike '%' || q || '%' or m.slug ilike '%' || q || '%'
            or exists (select 1 from staff s join auth.users u on u.id = s.user_id
                        where s.merchant_id = m.id and s.role = 'owner' and u.email ilike '%' || q || '%'))
  )
  select l.id, l.name, l.slug::text, l.status, l.plan, l.country::text, l.currency, l.created_at,
         (select u.email::text from staff s join auth.users u on u.id = s.user_id
           where s.merchant_id = l.id and s.role = 'owner' order by s.created_at limit 1),
         (select count(*) from memberships x where x.merchant_id = l.id),
         (select count(*) from staff x where x.merchant_id = l.id),
         (select count(*) from outlets x where x.merchant_id = l.id),
         (select count(*) from orders x where x.merchant_id = l.id and x.voided_at is null
            and x.ordered_at > now() - interval '30 days'),
         count(*) over ()
    from list l
   order by l.created_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

create or replace function admin_merchant(p_merchant uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare m merchants; out jsonb;
begin
  if not is_platform_admin() then raise exception 'Only RewardCard admins can see this.' using errcode = '42501'; end if;
  select * into m from merchants where id = p_merchant;
  if not found then raise exception 'That shop doesn''t exist.'; end if;
  select jsonb_build_object(
    'shop', jsonb_build_object('id', m.id, 'name', m.name, 'slug', m.slug, 'status', m.status, 'plan', m.plan,
      'country', m.country, 'currency', m.currency, 'timezone', m.timezone, 'created_at', m.created_at,
      'legal_name', m.legal_name, 'contact_email', m.contact_email, 'contact_phone', m.contact_phone),
    'counts', jsonb_build_object(
      'members', (select count(*) from memberships where merchant_id = m.id),
      'bills_30d', (select count(*) from orders where merchant_id = m.id and voided_at is null
                      and ordered_at > now() - interval '30 days'),
      'bills', (select count(*) from orders where merchant_id = m.id and voided_at is null)),
    'outlets', coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'status', o.status) order by o.created_at)
                           from outlets o where o.merchant_id = m.id), '[]'),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('email', u.email, 'role', s.role) order by s.created_at)
                         from staff s join auth.users u on u.id = s.user_id where s.merchant_id = m.id), '[]'),
    'audit', coalesce((select jsonb_agg(a order by a.at desc) from (
                         select l.at, l.action, l.reason, l.before, l.after, l.actor_email
                           from platform_audit_log l
                          where l.merchant_id = m.id order by l.at desc limit 20) a), '[]'))
  into out;
  return out;
end $$;

create or replace function admin_set_merchant_status(p_merchant uuid, p_status text, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare old_status text; why text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not is_platform_admin('owner') then
    raise exception 'Only RewardCard owners can change a shop''s status.' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('draft', 'active', 'suspended') then raise exception 'Choose draft, active or suspended.'; end if;
  if why is null then raise exception 'Give a reason. It is shown to the shop''s staff.'; end if;
  if length(why) > 500 then raise exception 'Keep the reason under 500 characters.'; end if;
  select status into old_status from merchants where id = p_merchant for update;
  if not found then raise exception 'That shop doesn''t exist.'; end if;
  if old_status = p_status then raise exception 'The shop is already %.', p_status; end if;
  update merchants set status = p_status, updated_at = now() where id = p_merchant;
  insert into platform_audit_log (actor, actor_email, action, merchant_id, reason, before, after)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'merchant.status', p_merchant, why,
          jsonb_build_object('status', old_status), jsonb_build_object('status', p_status));
end $$;

create or replace function admin_audit(p_merchant uuid default null, p_limit int default 100, p_offset int default 0)
returns table (at timestamptz, actor_email text, action text, merchant_id uuid, merchant_name text,
               target_email text, reason text, before jsonb, after jsonb)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not is_platform_admin() then raise exception 'Only RewardCard admins can see this.' using errcode = '42501'; end if;
  return query
  select l.at, l.actor_email, l.action, l.merchant_id, m.name, l.target_email, l.reason, l.before, l.after
    from platform_audit_log l
    left join merchants m on m.id = l.merchant_id
   where p_merchant is null or l.merchant_id = p_merchant
   order by l.at desc, l.id desc
   limit least(greatest(coalesce(p_limit, 100), 1), 500) offset greatest(coalesce(p_offset, 0), 0);
end $$;

create or replace function admin_list_admins()
returns table (user_id uuid, email text, role text, created_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not is_platform_admin() then raise exception 'Only RewardCard admins can see this.' using errcode = '42501'; end if;
  return query select p.user_id, u.email::text, p.role, p.created_at
                 from platform_admins p join auth.users u on u.id = p.user_id order by p.created_at;
end $$;

-- the person must have signed in once, so their account exists
create or replace function admin_grant(p_email text, p_role text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid; old_role text;
begin
  if not is_platform_admin('owner') then raise exception 'Only RewardCard owners can add admins.' using errcode = '42501'; end if;
  if p_role is null or p_role not in ('owner', 'support') then raise exception 'Choose owner or support.'; end if;
  if (select count(*) from auth.users where lower(email) = lower(trim(p_email))) > 1 then
    raise exception 'More than one account uses %. Add them in the SQL Editor instead.', trim(p_email);
  end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'No account uses %. Ask them to sign in once first.', trim(p_email); end if;
  perform 1 from platform_admins where role = 'owner' for update;
  select role into old_role from platform_admins where user_id = uid for update;
  if old_role = p_role then raise exception 'They are already %.', p_role; end if;
  if old_role = 'owner' and (select count(*) from platform_admins where role = 'owner') = 1 then
    raise exception 'RewardCard needs at least one owner.';
  end if;
  insert into platform_admins (user_id, role, created_by) values (uid, p_role, auth.uid())
  on conflict (user_id) do update set role = excluded.role;
  insert into platform_audit_log (actor, actor_email, action, target_user, target_email, before, after)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'admin.grant', uid, lower(trim(p_email)),
          case when old_role is null then null else jsonb_build_object('role', old_role) end,
          jsonb_build_object('role', p_role));
end $$;

create or replace function admin_revoke(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare old_role text;
begin
  if not is_platform_admin('owner') then raise exception 'Only RewardCard owners can remove admins.' using errcode = '42501'; end if;
  -- lock every owner row first (same order as admin_grant) so two owners can't remove each other at once
  perform 1 from platform_admins where role = 'owner' for update;
  select role into old_role from platform_admins where user_id = p_user for update;
  if old_role is null then raise exception 'They aren''t an admin.'; end if;
  if old_role = 'owner' and (select count(*) from platform_admins where role = 'owner') = 1 then
    raise exception 'RewardCard needs at least one owner.';
  end if;
  delete from platform_admins where user_id = p_user;
  insert into platform_audit_log (actor, actor_email, action, target_user, target_email, before)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'admin.revoke', p_user,
          (select email from auth.users where id = p_user), jsonb_build_object('role', old_role));
end $$;

-- the latest suspension reason, for the shop's own staff (not customers)
create or replace function staff_status_note(p_merchant uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select l.reason from platform_audit_log l
   where is_staff(p_merchant) and l.merchant_id = p_merchant and l.action = 'merchant.status'
     and l.after ->> 'status' = 'suspended'
     and (select status from merchants where id = p_merchant) = 'suspended'
   order by l.at desc, l.id desc limit 1;
$$;

do $$ declare f text; begin
  foreach f in array array[
    'is_platform_admin(text)', 'admin_merchants(text, text, int, int)', 'admin_merchant(uuid)',
    'admin_set_merchant_status(uuid, text, text)', 'admin_audit(uuid, int, int)', 'admin_list_admins()',
    'admin_grant(text, text)', 'admin_revoke(uuid)', 'staff_status_note(uuid)']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
