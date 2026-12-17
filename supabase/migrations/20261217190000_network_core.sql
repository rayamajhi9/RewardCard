-- Phase 6 task 1: network core. A network is a group of shops run by network
-- admins; RewardCard creates networks and appoints their admins. Shops apply to
-- join; network admins approve, reject, suspend or reinstate them.
--
-- * networks: one currency each (fixed), a fixed point value (value of 100 points
--   in minor units, so a point worth less than one minor unit is exact), status
--   draft/active/suspended, mode. Every network is pilot in Phase 6 (a check
--   constraint, so not even the SQL Editor can set 'live'): nothing settles between
--   shops until Phase 7, which relaxes it.
-- * network_admins: owner/admin per network (RewardCard appoints them).
-- * network_shops: a shop's application and membership; a shop is in at most one
--   network at a time (applied, approved or suspended). Every change is kept in the
--   append-only network_shop_events.
-- * Eligibility to apply or be approved: active shop, a plan with the network
--   feature (Plus), the network's currency, an active network.
-- * No client reads or writes these tables; everything goes through functions.
--   RewardCard changes are audited in platform_audit_log.
--
-- Rollback (no network rows yet; after that, keep the tables as records):
--   drop function if exists is_network_admin(uuid, text), network_shop_problem(uuid, uuid),
--     admin_create_network(text, text, char, int, text), admin_set_network_admin(uuid, text, text),
--     admin_remove_network_admin(uuid, uuid), admin_set_network_status(uuid, text, text),
--     admin_networks(), admin_network(uuid), my_networks(), network_overview(text),
--     network_decide_shop(uuid, text, text), network_options(uuid), network_apply(uuid, uuid), network_leave(uuid);
--   drop table if exists network_shop_events, network_shops, network_admins, networks;
--   drop function if exists network_shop_events_append_only();

create table if not exists networks (
  id          uuid primary key default gen_random_uuid(),
  slug        citext not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  name        text not null check (length(trim(name)) between 1 and 80),
  description text check (length(description) <= 500),
  currency    char(3) not null references currencies(code),
  value_per_100_points_minor int not null check (value_per_100_points_minor between 1 and 100000000),
  status      text not null default 'draft' check (status in ('draft', 'active', 'suspended')),
  -- pilot only until Phase 7 builds settlement; that migration relaxes this
  mode        text not null default 'pilot' constraint networks_mode_pilot check (mode = 'pilot'),
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table networks enable row level security;
revoke all on networks from anon, authenticated;

create table if not exists network_admins (
  network_id uuid not null references networks(id),
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null check (role in ('owner', 'admin')),
  created_by uuid,
  created_at timestamptz not null default now(),
  primary key (network_id, user_id)
);
alter table network_admins enable row level security;
revoke all on network_admins from anon, authenticated;

create table if not exists network_shops (
  id          uuid primary key default gen_random_uuid(),
  network_id  uuid not null references networks(id),
  merchant_id uuid not null references merchants(id),
  status      text not null check (status in ('applied', 'approved', 'rejected', 'suspended', 'left')),
  reason      text check (length(reason) <= 500),
  applied_by  uuid,
  applied_at  timestamptz not null default now(),
  decided_by  uuid,
  decided_at  timestamptz,
  updated_at  timestamptz not null default now()
);
-- at most one network at a time per shop
create unique index if not exists network_shops_one_open
  on network_shops (merchant_id) where status in ('applied', 'approved', 'suspended');
create index if not exists network_shops_network on network_shops (network_id, status);
alter table network_shops enable row level security;
revoke all on network_shops from anon, authenticated;

create table if not exists network_shop_events (
  id              bigint generated always as identity primary key,
  at              timestamptz not null default now(),
  network_shop_id uuid not null references network_shops(id),
  network_id      uuid not null,
  merchant_id     uuid not null,
  actor           uuid,
  actor_side      text not null check (actor_side in ('shop', 'network', 'rewardcard')),
  from_status     text,
  to_status       text not null,
  reason          text
);
alter table network_shop_events enable row level security;
revoke all on network_shop_events from anon, authenticated;

create or replace function network_shop_events_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'Network history can''t be changed.' using errcode = '42501';
end $$;
revoke all on function network_shop_events_append_only() from public, anon, authenticated;
drop trigger if exists network_shop_events_append_only on network_shop_events;
create trigger network_shop_events_append_only before update or delete on network_shop_events
  for each row execute function network_shop_events_append_only();
drop trigger if exists network_shop_events_no_truncate on network_shop_events;
create trigger network_shop_events_no_truncate before truncate on network_shop_events
  for each statement execute function network_shop_events_append_only();

-- p_role null = owner or admin of that network
create or replace function is_network_admin(p_network uuid, p_role text default null) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from network_admins
                  where network_id = p_network and user_id = auth.uid() and (p_role is null or role = p_role));
$$;
revoke all on function is_network_admin(uuid, text) from public, anon;
grant execute on function is_network_admin(uuid, text) to authenticated;

-- why a shop can't be in a network right now (null = it can)
create or replace function network_shop_problem(p_merchant uuid, p_network uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare m merchants; n networks; has_feature boolean;
begin
  select * into m from merchants where id = p_merchant;
  select * into n from networks where id = p_network;
  if m.id is null or n.id is null then return 'That shop or network doesn''t exist.'; end if;
  if n.status <> 'active' then return 'This network isn''t open to shops right now.'; end if;
  if m.status <> 'active' then return 'Only active shops can join a network.'; end if;
  if m.currency <> n.currency then
    return format('This network uses %s and the shop uses %s.', n.currency, m.currency);
  end if;
  select p.network into has_feature from billing_status(p_merchant) b join plans p on p.code = b.plan;
  if not coalesce(has_feature, false) then return 'Networks are part of the Plus plan.'; end if;
  return null;
end $$;
revoke all on function network_shop_problem(uuid, uuid) from public, anon, authenticated;

-- ---------- RewardCard (platform admins) ----------

create or replace function admin_create_network(p_name text, p_slug text, p_currency char(3),
                                                p_value_per_100_points_minor int, p_admin_email text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare n uuid; nm text := trim(coalesce(p_name, '')); sl text := lower(trim(coalesce(p_slug, '')));
begin
  if not is_platform_admin('owner') then
    raise exception 'Only RewardCard owners can create networks.' using errcode = '42501';
  end if;
  if nm = '' or length(nm) > 80 then raise exception 'Give the network a name under 80 characters.'; end if;
  if sl !~ '^[a-z0-9-]{3,40}$' then
    raise exception 'The link name needs 3 to 40 lowercase letters, numbers or dashes.';
  end if;
  if exists (select 1 from networks where slug = sl) then raise exception 'That link name is taken.'; end if;
  if not exists (select 1 from currencies where code = upper(p_currency)) then
    raise exception 'Choose a currency RewardCard supports.';
  end if;
  if p_value_per_100_points_minor is null or p_value_per_100_points_minor not between 1 and 100000000 then
    raise exception 'Set what 100 points are worth (at least 1 in the smallest unit of the currency).';
  end if;
  begin
    insert into networks (slug, name, currency, value_per_100_points_minor, created_by)
    values (sl, nm, upper(p_currency), p_value_per_100_points_minor, auth.uid())
    returning id into n;
  exception when unique_violation then
    raise exception 'That link name is taken.';
  end;
  insert into platform_audit_log (actor, actor_email, action, reason, after)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'network.create', nm,
          jsonb_build_object('network', n, 'slug', sl, 'currency', upper(p_currency),
                             'value_per_100_points_minor', p_value_per_100_points_minor));
  if nullif(trim(coalesce(p_admin_email, '')), '') is not null then
    perform admin_set_network_admin(n, p_admin_email, 'owner');
  end if;
  return n;
end $$;
revoke all on function admin_create_network(text, text, char, int, text) from public, anon;
grant execute on function admin_create_network(text, text, char, int, text) to authenticated;

create or replace function admin_set_network_admin(p_network uuid, p_email text, p_role text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid; old_role text; em text := lower(trim(coalesce(p_email, '')));
begin
  if not is_platform_admin('owner') then
    raise exception 'Only RewardCard owners can appoint network admins.' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('owner', 'admin') then raise exception 'Choose owner or admin.'; end if;
  if not exists (select 1 from networks where id = p_network) then raise exception 'That network doesn''t exist.'; end if;
  if (select count(*) from auth.users where lower(email) = em) > 1 then
    raise exception 'More than one account uses %.', em;
  end if;
  select id into uid from auth.users where lower(email) = em;
  if uid is null then raise exception 'No account uses %. Ask them to sign in once first.', em; end if;
  select role into old_role from network_admins where network_id = p_network and user_id = uid for update;
  if old_role = p_role then raise exception 'They are already a network %.', p_role; end if;
  insert into network_admins (network_id, user_id, role, created_by) values (p_network, uid, p_role, auth.uid())
  on conflict (network_id, user_id) do update set role = excluded.role;
  insert into platform_audit_log (actor, actor_email, action, target_user, target_email, before, after)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'network.admin', uid, em,
          case when old_role is null then null else jsonb_build_object('network', p_network, 'role', old_role) end,
          jsonb_build_object('network', p_network, 'role', p_role));
end $$;
revoke all on function admin_set_network_admin(uuid, text, text) from public, anon;
grant execute on function admin_set_network_admin(uuid, text, text) to authenticated;

create or replace function admin_remove_network_admin(p_network uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare old_role text;
begin
  if not is_platform_admin('owner') then
    raise exception 'Only RewardCard owners can remove network admins.' using errcode = '42501';
  end if;
  delete from network_admins where network_id = p_network and user_id = p_user returning role into old_role;
  if old_role is null then raise exception 'They aren''t an admin of this network.'; end if;
  insert into platform_audit_log (actor, actor_email, action, target_user, target_email, before)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'network.admin_remove', p_user,
          (select email from auth.users where id = p_user), jsonb_build_object('network', p_network, 'role', old_role));
end $$;
revoke all on function admin_remove_network_admin(uuid, uuid) from public, anon;
grant execute on function admin_remove_network_admin(uuid, uuid) to authenticated;

create or replace function admin_set_network_status(p_network uuid, p_status text, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare old_status text; why text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not is_platform_admin('owner') then
    raise exception 'Only RewardCard owners can change a network''s status.' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('draft', 'active', 'suspended') then
    raise exception 'Choose draft, active or suspended.';
  end if;
  if why is null then raise exception 'Give a reason.'; end if;
  if length(why) > 500 then raise exception 'Keep the reason under 500 characters.'; end if;
  select status into old_status from networks where id = p_network for update;
  if not found then raise exception 'That network doesn''t exist.'; end if;
  if old_status = p_status then raise exception 'The network is already %.', p_status; end if;
  if (old_status, p_status) not in (('draft', 'active'), ('active', 'suspended'), ('active', 'draft'), ('suspended', 'active')) then
    raise exception 'A % network can''t be set to %.', old_status, p_status;
  end if;
  update networks set status = p_status, updated_at = now() where id = p_network;
  insert into platform_audit_log (actor, actor_email, action, reason, before, after)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'network.status', why,
          jsonb_build_object('network', p_network, 'status', old_status),
          jsonb_build_object('network', p_network, 'status', p_status));
end $$;
revoke all on function admin_set_network_status(uuid, text, text) from public, anon;
grant execute on function admin_set_network_status(uuid, text, text) to authenticated;

create or replace function admin_networks() returns table (
  id uuid, slug text, name text, currency text, status text, mode text, value_per_100_points_minor int,
  shops bigint, applications bigint, admins bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not is_platform_admin() then raise exception 'not a RewardCard admin' using errcode = '42501'; end if;
  return query
    select n.id, n.slug::text, n.name, n.currency::text, n.status, n.mode, n.value_per_100_points_minor,
           (select count(*) from network_shops s where s.network_id = n.id and s.status in ('approved', 'suspended')),
           (select count(*) from network_shops s where s.network_id = n.id and s.status = 'applied'),
           (select count(*) from network_admins a where a.network_id = n.id),
           n.created_at
      from networks n order by n.created_at desc;
end $$;
revoke all on function admin_networks() from public, anon;
grant execute on function admin_networks() to authenticated;

-- one network for RewardCard admins: settings, admins (with emails) and shops
create or replace function admin_network(p_network uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not is_platform_admin() then raise exception 'not a RewardCard admin' using errcode = '42501'; end if;
  return (select jsonb_build_object(
    'network', to_jsonb(n) - 'created_by',
    'admins', (select coalesce(jsonb_agg(jsonb_build_object('user_id', a.user_id, 'email', u.email, 'role', a.role)
                                         order by a.role desc, u.email), '[]'::jsonb)
                 from network_admins a join auth.users u on u.id = a.user_id where a.network_id = n.id),
    'shops', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'merchant_id', s.merchant_id, 'shop', m.name,
                                                           'slug', m.slug, 'status', s.status, 'reason', s.reason,
                                                           'applied_at', s.applied_at, 'decided_at', s.decided_at)
                                        order by s.applied_at desc), '[]'::jsonb)
                from network_shops s join merchants m on m.id = s.merchant_id where s.network_id = n.id))
    from networks n where n.id = p_network);
end $$;
revoke all on function admin_network(uuid) from public, anon;
grant execute on function admin_network(uuid) to authenticated;

-- ---------- network admins ----------

create or replace function my_networks() returns table (slug text, name text, role text)
language sql stable security definer set search_path = public, pg_temp as $$
  select n.slug::text, n.name, a.role from network_admins a join networks n on n.id = a.network_id
   where a.user_id = auth.uid() order by n.name;
$$;
revoke all on function my_networks() from public, anon;
grant execute on function my_networks() to authenticated;

-- the network page: settings and every shop's application (no customer data)
create or replace function network_overview(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare n networks;
begin
  select * into n from networks where slug = p_slug;
  if n.id is null or not (is_network_admin(n.id) or is_platform_admin()) then
    raise exception 'Not found.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'network', to_jsonb(n) - 'created_by',
    'role', (select role from network_admins where network_id = n.id and user_id = auth.uid()),
    'shops', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', s.id, 'shop', m.name, 'slug', m.slug, 'logo_url', m.logo_url, 'status', s.status,
                 'reason', s.reason, 'applied_at', s.applied_at, 'decided_at', s.decided_at,
                 'city', (select o.address->>'city' from outlets o where o.merchant_id = m.id and o.status = 'active'
                           order by o.created_at limit 1),
                 -- the shop's plan is its own business: network admins see only that it can't take part
                 'problem', case when s.status in ('applied', 'approved') and network_shop_problem(m.id, n.id) is not null
                                 then 'This shop can''t take part right now (its plan, currency or status). The shop sees why.' end,
                 -- an earlier rejection or suspension in this network, so a re-application is decided knowingly
                 'previous', (select jsonb_build_object('status', e.to_status, 'reason', e.reason, 'at', e.at)
                                from network_shop_events e
                               where e.network_id = n.id and e.merchant_id = m.id and e.network_shop_id <> s.id
                                 and e.to_status in ('rejected', 'suspended')
                               order by e.id desc limit 1))
               order by (s.status = 'applied') desc, s.applied_at desc), '[]'::jsonb)
                from network_shops s join merchants m on m.id = s.merchant_id
               where s.network_id = n.id and s.status <> 'left'));
end $$;
revoke all on function network_overview(text) from public, anon;
grant execute on function network_overview(text) to authenticated;

-- approve / reject an application, suspend / reinstate a member shop
create or replace function network_decide_shop(p_network_shop uuid, p_decision text, p_reason text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare s network_shops; why text := nullif(trim(coalesce(p_reason, '')), ''); to_status text; problem text;
        side text;
begin
  select * into s from network_shops where id = p_network_shop for update;
  if s.id is null then raise exception 'That application doesn''t exist.'; end if;
  if is_network_admin(s.network_id) then side := 'network';
  elsif is_platform_admin('owner') then side := 'rewardcard';
  else raise exception 'Only this network''s admins can decide.' using errcode = '42501';
  end if;
  -- nobody decides on a shop they run
  if exists (select 1 from staff where merchant_id = s.merchant_id and user_id = auth.uid()) then
    raise exception 'You can''t decide on a shop you work at. Ask another admin.' using errcode = '42501';
  end if;
  if length(why) > 500 then raise exception 'Keep the reason under 500 characters.'; end if;
  -- a suspension by RewardCard is lifted only by RewardCard
  if p_decision = 'reinstate' and side = 'network'
     and (select e.actor_side from network_shop_events e where e.network_shop_id = s.id and e.to_status = 'suspended'
           order by e.id desc limit 1) = 'rewardcard' then
    raise exception 'RewardCard suspended this shop. Only RewardCard can reinstate it.' using errcode = '42501';
  end if;
  to_status := case
    when p_decision = 'approve'   and s.status = 'applied'   then 'approved'
    when p_decision = 'reject'    and s.status = 'applied'   then 'rejected'
    when p_decision = 'suspend'   and s.status = 'approved'  then 'suspended'
    when p_decision = 'reinstate' and s.status = 'suspended' then 'approved'
  end;
  if to_status is null then raise exception 'That can''t be done to a shop that is %.', s.status; end if;
  if to_status in ('rejected', 'suspended') and why is null then
    raise exception 'Give a reason. The shop sees it.';
  end if;
  if to_status = 'approved' then
    problem := network_shop_problem(s.merchant_id, s.network_id);
    if problem is not null then raise exception '%', problem; end if;
  end if;
  update network_shops set status = to_status, reason = why, decided_by = auth.uid(), decided_at = now(),
                           updated_at = now()
   where id = s.id;
  insert into network_shop_events (network_shop_id, network_id, merchant_id, actor, actor_side, from_status, to_status, reason)
  values (s.id, s.network_id, s.merchant_id, auth.uid(), side, s.status, to_status, why);
  if side = 'rewardcard' then
    insert into platform_audit_log (actor, actor_email, action, merchant_id, reason, before, after)
    values (auth.uid(), (select email from auth.users where id = auth.uid()), 'network.shop', s.merchant_id, why,
            jsonb_build_object('network', s.network_id, 'status', s.status),
            jsonb_build_object('network', s.network_id, 'status', to_status));
  end if;
end $$;
revoke all on function network_decide_shop(uuid, text, text) from public, anon;
grant execute on function network_decide_shop(uuid, text, text) to authenticated;

-- ---------- shops ----------

-- Settings > Network: the shop's current network (if any) and the ones it could apply to
create or replace function network_options(p_merchant uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare cur jsonb;
begin
  if not can(p_merchant, 'settings') then raise exception 'not allowed' using errcode = '42501'; end if;
  select jsonb_build_object('id', s.id, 'network', n.name, 'slug', n.slug, 'status', s.status, 'reason', s.reason,
                            'mode', n.mode, 'network_status', n.status, 'applied_at', s.applied_at,
                            'decided_at', s.decided_at,
                            'problem', case when s.status = 'approved' then network_shop_problem(p_merchant, n.id) end)
    into cur
    from network_shops s join networks n on n.id = s.network_id
   where s.merchant_id = p_merchant and s.status in ('applied', 'approved', 'suspended');
  return jsonb_build_object(
    'current', cur,
    'last', case when cur is null then
              (select jsonb_build_object('network', n.name, 'status', s.status, 'reason', s.reason, 'at', s.updated_at)
                 from network_shops s join networks n on n.id = s.network_id
                where s.merchant_id = p_merchant order by s.updated_at desc limit 1) end,
    'available', (select coalesce(jsonb_agg(jsonb_build_object(
                     'id', n.id, 'name', n.name, 'slug', n.slug, 'description', n.description, 'mode', n.mode,
                     'shops', (select count(*) from network_shops x where x.network_id = n.id and x.status = 'approved'),
                     'problem', network_shop_problem(p_merchant, n.id)) order by n.name), '[]'::jsonb)
                    from networks n
                   where n.status = 'active' and n.currency = (select currency from merchants where id = p_merchant)));
end $$;
revoke all on function network_options(uuid) from public, anon;
grant execute on function network_options(uuid) to authenticated;

create or replace function network_apply(p_merchant uuid, p_network uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare problem text; ns_id uuid;
begin
  if not can(p_merchant, 'settings') then
    raise exception 'Only the shop''s owner or an admin can apply to a network.' using errcode = '42501';
  end if;
  perform 1 from merchants where id = p_merchant for no key update;
  if exists (select 1 from network_shops where merchant_id = p_merchant and status in ('applied', 'approved', 'suspended')) then
    raise exception 'This shop is already in a network or waiting for one. Leave it first.';
  end if;
  problem := network_shop_problem(p_merchant, p_network);
  if problem is not null then raise exception '%', problem; end if;
  insert into network_shops (network_id, merchant_id, status, applied_by) values (p_network, p_merchant, 'applied', auth.uid())
  returning network_shops.id into ns_id;
  insert into network_shop_events (network_shop_id, network_id, merchant_id, actor, actor_side, from_status, to_status)
  values (ns_id, p_network, p_merchant, auth.uid(), 'shop', null, 'applied');
  return ns_id;
end $$;
revoke all on function network_apply(uuid, uuid) from public, anon;
grant execute on function network_apply(uuid, uuid) to authenticated;

-- withdraw an application or leave the network
create or replace function network_leave(p_merchant uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare s network_shops;
begin
  if not can(p_merchant, 'settings') then
    raise exception 'Only the shop''s owner or an admin can leave a network.' using errcode = '42501';
  end if;
  select * into s from network_shops
   where merchant_id = p_merchant and status in ('applied', 'approved', 'suspended') for update;
  if s.id is null then raise exception 'This shop isn''t in a network.'; end if;
  update network_shops set status = 'left', reason = null, updated_at = now() where id = s.id;
  insert into network_shop_events (network_shop_id, network_id, merchant_id, actor, actor_side, from_status, to_status)
  values (s.id, s.network_id, s.merchant_id, auth.uid(), 'shop', s.status, 'left');
end $$;
revoke all on function network_leave(uuid) from public, anon;
grant execute on function network_leave(uuid) to authenticated;
