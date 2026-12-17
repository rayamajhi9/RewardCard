"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { getMemberContext } from "@/lib/member";
import { isLang, LANG_COOKIE } from "@/lib/i18n";

export async function joinProgram(_: string | null, form: FormData): Promise<string | null> {
  const slug = String(form.get("slug") ?? "");
  const name = String(form.get("name") ?? "").trim();
  const { t } = await getMemberContext(slug);
  if (!name) return t("common.enterName");
  const supabase = await createClient();
  const { error } = await supabase.rpc("join_merchant", { p_slug: slug, p_name: name });
  if (error) return error.message;
  revalidatePath(`/m/${slug}`);
  return null;
}

async function myMembership(slug: string) {
  const supabase = await createClient();
  const { t } = await getMemberContext(slug);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error(t("common.signInAgain"));
  // filter on the signed-in customer: staff can read every membership of their shop
  const { data: me } = await supabase.rpc("my_profile");
  const customerId = (me as { id?: string } | null)?.id;
  const { data } = customerId
    ? await supabase
        .from("memberships")
        .select("id, merchant:merchants!inner(slug)")
        .eq("merchant.slug", slug)
        .eq("customer_id", customerId)
        .maybeSingle()
    : { data: null };
  if (!data) throw new Error(t("common.joinFirst"));
  return { supabase, membershipId: data.id as string, t };
}

// The customer replaces their card code (a lost phone, a shared screenshot).
export async function newCardCode(_: string | null, form: FormData): Promise<string | null> {
  const slug = String(form.get("slug") ?? "");
  try {
    const { supabase, membershipId } = await myMembership(slug);
    const { error } = await supabase.rpc("new_card_code", { p_membership: membershipId });
    if (error) return error.message;
  } catch (e) {
    return (e as Error).message;
  }
  revalidatePath(`/m/${slug}`);
  return null;
}

export type ClaimResult = { error?: string; code?: string } | null;

export async function claimReward(_: ClaimResult, form: FormData): Promise<ClaimResult> {
  const slug = String(form.get("slug") ?? "");
  let code: string | undefined;
  try {
    const { supabase, membershipId, t } = await myMembership(slug);
    const { data: id, error } = await supabase.rpc("redeem_reward", {
      p_membership: membershipId,
      p_reward: String(form.get("reward") ?? ""),
    });
    if (error) return { error: error.message === "not enough points" ? t("claim.notEnough") : error.message };
    const { data } = await supabase.from("redemptions").select("claim_code").eq("id", id as string).maybeSingle();
    code = data?.claim_code ?? undefined;
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath(`/m/${slug}`, "layout");
  return { code };
}

export async function cancelMyVoucher(form: FormData) {
  const slug = String(form.get("slug") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_voucher", { p_redemption: String(form.get("id") ?? "") });
  if (error) throw new Error(error.message);
  revalidatePath(`/m/${slug}`, "layout");
}

export async function markInboxRead(slug: string) {
  const { supabase, membershipId } = await myMembership(slug);
  await supabase.rpc("mark_inbox_read", { p_membership: membershipId });
  revalidatePath(`/m/${slug}`, "layout");
}

export async function savePrefs(_: string | null, form: FormData): Promise<string | null> {
  const slug = String(form.get("slug") ?? "");
  const name = String(form.get("name") ?? "").trim();
  const { t } = await getMemberContext(slug);
  if (!name) return t("common.enterName");
  if (name.length > 80) return t("common.nameTooLong");
  try {
    const { supabase, membershipId } = await myMembership(slug);
    const { error } = await supabase.rpc("set_member_prefs", {
      p_membership: membershipId,
      p_name: name,
      p_marketing: form.get("marketing") === "on",
      p_leaderboard: form.get("leaderboard") === "on",
    });
    if (error) return error.message;
  } catch (e) {
    return (e as Error).message;
  }
  revalidatePath(`/m/${slug}`, "layout");
  return "Saved.";
}

// The customer's language for these pages: saved on their account (so it
// follows them to other devices) and in a cookie (so sign-in follows it too).
export async function setLanguage(_: string | null, form: FormData): Promise<string | null> {
  const slug = String(form.get("slug") ?? "");
  const lang = form.get("lang");
  if (!isLang(lang)) return "Choose a language from the list.";
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_preferred_language", { p_lang: lang });
  if (error) return error.message;
  (await cookies()).set(LANG_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath(`/m/${slug}`, "layout");
  return "ok";
}
