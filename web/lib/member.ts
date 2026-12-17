import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { translator } from "@/lib/i18n";
import { requestLang } from "@/lib/i18n/server";

export type MemberMerchant = {
  id: string;
  name: string; // the card name when the shop set one
  slug: string;
  currency: string;
  timezone: string;
  status: "draft" | "active" | "suspended";
  brand_color: string | null;
  logo_url: string | null;
  default_language: string;
};
export type Membership = {
  id: string;
  points_balance: number;
  lifetime_spend_minor: number;
  visit_count: number;
  marketing_opt_in: boolean;
  show_on_leaderboard: boolean;
  card_code: string;
};

// Everything a member page needs to know about who is looking at it.
export const getMemberContext = cache(async (slug: string) => {
  const supabase = await createClient();
  const { data: row } = await supabase
    .from("merchants")
    .select("id, name, card_name, slug, currency, timezone, status, brand_color, logo_url, default_language")
    .eq("slug", slug)
    .maybeSingle();
  if (!row) notFound();
  const { card_name, ...rest } = row;
  const merchant = { ...rest, name: card_name || row.name } as MemberMerchant;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    const lang = await requestLang({ shopDefault: merchant.default_language });
    return { supabase, merchant, user: null, staff: false, me: null, membership: null, lang, t: translator(lang) };
  }
  const [{ data: staffRow }, { data: me }] = await Promise.all([
    supabase.from("staff").select("role").eq("merchant_id", merchant.id).eq("user_id", user.id).maybeSingle(),
    // the customer's own row (staff can't read user_id or language through the API)
    supabase.rpc("my_profile"),
  ]);
  const { data: membership } = me
    ? await supabase
        .from("memberships")
        .select("id, points_balance, lifetime_spend_minor, visit_count, marketing_opt_in, show_on_leaderboard, card_code")
        .eq("merchant_id", merchant.id)
        .eq("customer_id", me.id)
        .maybeSingle()
    : { data: null };
  const lang = await requestLang({ customer: me?.preferred_language, shopDefault: merchant.default_language });
  return {
    lang,
    t: translator(lang),
    supabase,
    merchant: merchant as MemberMerchant,
    user,
    staff: Boolean(staffRow),
    me: me as { id: string; name: string | null; preferred_language: string | null } | null,
    membership: membership as Membership | null,
  };
});

// For the member-only tabs: send anyone who isn't a member back to the card page.
export async function requireMember(slug: string) {
  const ctx = await getMemberContext(slug);
  if (!ctx.user || !ctx.membership) redirect(`/m/${slug}`);
  return { ...ctx, user: ctx.user, membership: ctx.membership };
}

export async function unreadCount(membershipId: string) {
  const supabase = await createClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("membership_id", membershipId)
    .is("read_at", null);
  return count ?? 0;
}
