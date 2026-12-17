-- "I've paid": a shop owner tells RewardCard they paid the open invoice, so a
-- RewardCard owner can check the bank or wallet and record the payment.
--
-- billing_payment_notices: one row per invoice (telling us again updates it).
--   Waiting while the invoice is open and the notice isn't dismissed; done once
--   the invoice is paid. A notice never changes the plan: only
--   admin_record_payment does.
-- billing_report_payment(m, ...)        owner; needs an open invoice; at most 5 a day per shop
-- billing_payment_notice(m)             the notice for the open invoice (shop owner/admin or RewardCard)
-- admin_payment_notices()               RewardCard admins: notices waiting to be checked
-- admin_dismiss_payment_notice(id, why) RewardCard owners: the payment wasn't found; audited
-- The app emails BILLING_NOTIFY_EMAIL when billing_report_payment returns notify = true:
--   a new notice or one sent again after "not found", and at most 30 such emails an hour
--   across all shops (the notice is still saved and listed in /admin past that).
--
-- Rollback:
--   drop function if exists billing_report_payment(uuid, text, text, date, text), billing_payment_notice(uuid),
--     admin_payment_notices(), admin_dismiss_payment_notice(uuid, text), billing_notice_json(billing_payment_notices);
--   drop table if exists billing_payment_notices;

create table if not exists billing_payment_notices (
  id                 uuid primary key default gen_random_uuid(),
  merchant_id        uuid not null references merchants(id) on delete cascade,
  invoice_id         uuid not null unique references billing_invoices(id) on delete cascade,
  method             text not null check (method in ('bank', 'esewa', 'khalti', 'cash', 'other')),
  reference          text not null check (length(reference) between 1 and 120),
  paid_on            date not null,
  note               text check (length(note) <= 500),
  reports            int not null default 1,
  created_by         uuid,
  created_by_email   text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  dismissed_at       timestamptz,
  dismissed_by_email text,
  dismiss_reason     text
);
create index if not exists billing_payment_notices_merchant on billing_payment_notices (merchant_id);
alter table billing_payment_notices enable row level security;
revoke all on billing_payment_notices from anon, authenticated;

create or replace function billing_notice_json(n billing_payment_notices) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select case when n.id is null then null else jsonb_build_object(
    'id', n.id, 'method', n.method, 'reference', n.reference, 'paid_on', n.paid_on, 'note', n.note,
    'reports', n.reports, 'created_by_email', n.created_by_email, 'updated_at', n.updated_at,
    'dismissed_at', n.dismissed_at, 'dismiss_reason', n.dismiss_reason) end;
$$;
revoke all on function billing_notice_json(billing_payment_notices) from public, anon, authenticated;

create or replace function billing_report_payment(p_merchant uuid, p_method text, p_reference text,
                                                  p_paid_on date, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare inv billing_invoices; n billing_payment_notices; today date; ref text := trim(coalesce(p_reference, ''));
        was_waiting boolean; notify boolean;
begin
  if not is_staff(p_merchant, array['owner']) then
    raise exception 'Only the shop''s owner can tell us about a payment.' using errcode = '42501';
  end if;
  select * into inv from billing_invoices where merchant_id = p_merchant and status = 'open' for update;
  if not found then raise exception 'There''s nothing to pay right now.'; end if;
  if p_method is null or p_method not in ('bank', 'esewa', 'khalti', 'cash', 'other') then
    raise exception 'Choose how you paid.';
  end if;
  if ref = '' then raise exception 'Enter the transaction ID or reference from your bank or wallet.'; end if;
  if length(ref) > 120 then raise exception 'The reference is too long.'; end if;
  if length(coalesce(p_note, '')) > 500 then raise exception 'The note is too long.'; end if;
  select (now() at time zone timezone)::date into today from merchants where id = p_merchant;
  if p_paid_on is null or p_paid_on > today then raise exception 'The payment date can''t be in the future.'; end if;
  if p_paid_on < today - 60 then raise exception 'Choose a payment date in the last 60 days.'; end if;
  -- each notice emails RewardCard, so keep it to a few a day
  if (select count(*) from subscription_events where merchant_id = p_merchant
        and action = 'billing.payment_reported' and at > now() - interval '24 hours') >= 5 then
    raise exception 'You''ve told us about a payment 5 times today. RewardCard will contact you.';
  end if;
  select dismissed_at is null into was_waiting from billing_payment_notices where invoice_id = inv.id;
  -- email only for news (a new notice, or one sent again after "not found"), and not too often overall
  notify := coalesce(was_waiting, false) = false
            and (select count(*) from subscription_events
                  where action = 'billing.payment_reported' and after->>'notified' = 'true'
                    and at > now() - interval '1 hour') < 30;
  insert into billing_payment_notices (merchant_id, invoice_id, method, reference, paid_on, note, created_by, created_by_email)
  values (p_merchant, inv.id, p_method, ref, p_paid_on, nullif(trim(coalesce(p_note, '')), ''), auth.uid(),
          (select email from auth.users where id = auth.uid()))
  on conflict (invoice_id) do update
    set method = excluded.method, reference = excluded.reference, paid_on = excluded.paid_on, note = excluded.note,
        reports = billing_payment_notices.reports + 1, created_by = excluded.created_by,
        created_by_email = excluded.created_by_email, updated_at = now(),
        dismissed_at = null, dismissed_by_email = null, dismiss_reason = null
  returning * into n;
  perform billing_event(p_merchant, 'billing.payment_reported',
                        format('RC-%s via %s, ref %s', lpad(inv.number::text, 6, '0'), p_method, ref), null,
                        jsonb_build_object('invoice', 'RC-' || lpad(inv.number::text, 6, '0'), 'method', p_method,
                                           'reference', ref, 'paid_on', p_paid_on, 'notified', notify));
  return billing_notice_json(n) || jsonb_build_object(
    'shop', (select name from merchants where id = p_merchant),
    'invoice', 'RC-' || lpad(inv.number::text, 6, '0'), 'plan', inv.plan, 'interval', inv.interval,
    'amount_minor', inv.amount_minor, 'currency', inv.currency, 'notify', notify);
end $$;
revoke all on function billing_report_payment(uuid, text, text, date, text) from public, anon;
grant execute on function billing_report_payment(uuid, text, text, date, text) to authenticated;

create or replace function billing_payment_notice(p_merchant uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not (can(p_merchant, 'settings') or is_platform_admin()) then
    raise exception 'Only the shop''s owner or an admin can see billing.' using errcode = '42501';
  end if;
  return (select billing_notice_json(n) from billing_payment_notices n
            join billing_invoices i on i.id = n.invoice_id
           where n.merchant_id = p_merchant and i.status = 'open');
end $$;
revoke all on function billing_payment_notice(uuid) from public, anon;
grant execute on function billing_payment_notice(uuid) to authenticated;

create or replace function admin_payment_notices() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not is_platform_admin() then raise exception 'Only RewardCard admins can see this.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(billing_notice_json(n) || jsonb_build_object(
            'merchant_id', m.id, 'shop', m.name, 'invoice', 'RC-' || lpad(i.number::text, 6, '0'),
            'plan', i.plan, 'interval', i.interval, 'amount_minor', i.amount_minor, 'currency', i.currency)
            order by n.updated_at)
    from billing_payment_notices n
    join billing_invoices i on i.id = n.invoice_id
    join merchants m on m.id = n.merchant_id
   where i.status = 'open' and n.dismissed_at is null), '[]');
end $$;
revoke all on function admin_payment_notices() from public, anon;
grant execute on function admin_payment_notices() to authenticated;

create or replace function admin_dismiss_payment_notice(p_notice uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare n billing_payment_notices; why text := nullif(trim(coalesce(p_reason, '')), '');
        em text := (select email from auth.users where id = auth.uid());
begin
  if not is_platform_admin('owner') then
    raise exception 'Only RewardCard owners can change billing.' using errcode = '42501';
  end if;
  if why is null then raise exception 'Give a reason. The shop sees it.'; end if;
  select n0.* into n from billing_payment_notices n0
    join billing_invoices i on i.id = n0.invoice_id and i.status = 'open'
   where n0.id = p_notice for update of n0;
  if not found or n.dismissed_at is not null then raise exception 'That notice isn''t waiting any more.'; end if;
  update billing_payment_notices set dismissed_at = now(), dismissed_by_email = em, dismiss_reason = why where id = p_notice;
  perform billing_event(n.merchant_id, 'billing.payment_not_found', why, billing_notice_json(n), null, true);
  return n.merchant_id;
end $$;
revoke all on function admin_dismiss_payment_notice(uuid, text) from public, anon;
grant execute on function admin_dismiss_payment_notice(uuid, text) to authenticated;
