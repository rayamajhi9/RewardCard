-- Phase 3 task 4: language preferences for the customer pages.
--
-- merchants.default_language: the language a shop's customer pages use when the
--   customer hasn't chosen one and the browser asks for none we have.
-- customers.preferred_language: the customer's own choice, set from their card's
--   Settings tab. null means "not chosen".
-- set_preferred_language(lang): the signed-in customer sets their own choice.
--
-- Staff pages stay English. SQL error messages stay English.
--
-- Rollback (forward-only data is just two nullable/defaulted columns):
--   drop function if exists set_preferred_language(text);
--   alter table customers drop column if exists preferred_language;
--   alter table merchants drop column if exists default_language;

alter table merchants
  add column if not exists default_language text not null default 'en'
  constraint merchants_default_language_check check (default_language in ('en', 'ne'));

-- merchants SELECT is granted column by column (20261216160000), so new columns need a grant.
grant select (default_language) on merchants to anon, authenticated;

alter table customers
  add column if not exists preferred_language text
  constraint customers_preferred_language_check check (preferred_language in ('en', 'ne'));

create or replace function set_preferred_language(p_lang text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  if p_lang is not null and p_lang not in ('en', 'ne') then
    raise exception 'Choose English or Nepali.';
  end if;
  -- only the caller's own customer row; staff accounts without one change nothing
  update customers set preferred_language = p_lang, updated_at = now() where user_id = auth.uid();
end $$;

revoke all on function set_preferred_language(text) from public, anon;
grant execute on function set_preferred_language(text) to authenticated;
