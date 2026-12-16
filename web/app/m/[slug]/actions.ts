"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function joinProgram(_: string | null, form: FormData): Promise<string | null> {
  const slug = String(form.get("slug") ?? "");
  const name = String(form.get("name") ?? "").trim();
  if (!name) return "Please enter your name.";
  const supabase = await createClient();
  const { error } = await supabase.rpc("join_merchant", { p_slug: slug, p_name: name });
  if (error) return error.message;
  revalidatePath(`/m/${slug}`);
  return null;
}

async function myMembership(slug: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in again.");
  // filter on the signed-in customer: staff can read every membership of their shop
  const { data } = await supabase
    .from("memberships")
    .select("id, merchant:merchants!inner(slug), customer:customers!inner(user_id)")
    .eq("merchant.slug", slug)
    .eq("customer.user_id", user.id)
    .maybeSingle();
  if (!data) throw new Error("You need to join first.");
  return { supabase, membershipId: data.id as string };
}

export type ClaimResult = { error?: string; code?: string } | null;

export async function claimReward(_: ClaimResult, form: FormData): Promise<ClaimResult> {
  const slug = String(form.get("slug") ?? "");
  let code: string | undefined;
  try {
    const { supabase, membershipId } = await myMembership(slug);
    const { data: id, error } = await supabase.rpc("redeem_reward", {
      p_membership: membershipId,
      p_reward: String(form.get("reward") ?? ""),
    });
    if (error) return { error: error.message === "not enough points" ? "You don't have enough points yet." : error.message };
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
  if (!name) return "Please enter your name.";
  if (name.length > 80) return "Keep your name under 80 characters.";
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
