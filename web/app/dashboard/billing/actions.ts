"use server";

import { revalidatePath } from "next/cache";
import { requireStaffMerchant } from "@/lib/session";

export type BillingResult = { error?: string; ok?: string } | null;

const PLANS = ["free", "growth", "plus"];

// The database checks that the caller is the shop's owner and works out prices
// and discounts; these actions only pass the choice on.
export async function choosePlan(_: BillingResult, form: FormData): Promise<BillingResult> {
  const { supabase, merchant, role } = await requireStaffMerchant();
  if (role !== "owner") return { error: "Only the shop's owner can change the plan." };
  const plan = String(form.get("plan") ?? "");
  const interval = String(form.get("interval") ?? "month");
  const promo = String(form.get("promo") ?? "").trim();
  if (!PLANS.includes(plan)) return { error: "Choose Free, Growth or Plus." };
  if (interval !== "month" && interval !== "year") return { error: "Choose monthly or yearly." };
  if (promo.length > 30) return { error: "That promo code isn't valid." };
  const { error } = await supabase.rpc("billing_choose_plan", {
    p_merchant: merchant.id,
    p_plan: plan,
    p_interval: interval,
    p_promo: promo || null,
  });
  if (error) return { error: error.message };
  revalidatePath("/dashboard", "layout");
  return {
    ok: plan === "free" ? "Done. Your plan is updated." : "Your invoice is ready under To pay. Pay it with the reference shown.",
  };
}

export async function cancelPlan(): Promise<BillingResult> {
  const { supabase, merchant, role } = await requireStaffMerchant();
  if (role !== "owner") return { error: "Only the shop's owner can change the plan." };
  const { error } = await supabase.rpc("billing_cancel", { p_merchant: merchant.id });
  if (error) return { error: error.message };
  revalidatePath("/dashboard", "layout");
  return { ok: "Cancelled." };
}

export async function resumePlan(): Promise<BillingResult> {
  const { supabase, merchant, role } = await requireStaffMerchant();
  if (role !== "owner") return { error: "Only the shop's owner can change the plan." };
  const { error } = await supabase.rpc("billing_resume", { p_merchant: merchant.id });
  if (error) return { error: error.message };
  revalidatePath("/dashboard", "layout");
  return { ok: "Your plan will carry on." };
}
