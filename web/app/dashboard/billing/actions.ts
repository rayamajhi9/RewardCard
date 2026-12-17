"use server";

import { revalidatePath } from "next/cache";
import { requireStaffMerchant } from "@/lib/session";
import { formatMoney } from "@/lib/money";
import { METHOD_NAMES, type Quote } from "@/lib/billing";
import { notifyPaymentNotice } from "@/lib/providers/notifier";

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
    ok: plan === "free" ? "Done. Your plan is updated." : "Your invoice is ready at the top of this page. Pay it with the reference shown.",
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

export type QuoteResult = { code: string; quotes: Quote[] } | { error: string };

// Promo preview for the plan cards. Read-only: the database checks the code the
// same way it will when the invoice is made.
export async function quotePromo(code: string): Promise<QuoteResult> {
  const { supabase, merchant, role } = await requireStaffMerchant();
  if (role !== "owner") return { error: "Only the shop's owner can change the plan." };
  const trimmed = String(code ?? "").trim();
  if (!trimmed) return { error: "Enter a promo code." };
  if (trimmed.length > 30) return { error: "That promo code isn't valid." };
  const { data, error } = await supabase.rpc("billing_quote", { p_merchant: merchant.id, p_promo: trimmed });
  if (error) return { error: error.message };
  const r = data as { error?: string; code?: string; quotes?: Quote[] };
  if (r.error) return { error: r.error };
  return { code: r.code ?? trimmed.toUpperCase(), quotes: r.quotes ?? [] };
}

// Drops the open invoice without changing the plan (wrong plan, or to add a promo code).
export async function cancelInvoice(): Promise<BillingResult> {
  const { supabase, merchant, role } = await requireStaffMerchant();
  if (role !== "owner") return { error: "Only the shop's owner can change the plan." };
  const { error } = await supabase.rpc("billing_cancel_invoice", { p_merchant: merchant.id });
  if (error) return { error: error.message };
  revalidatePath("/dashboard", "layout");
  return { ok: "Invoice cancelled. Nothing was charged." };
}

type NoticeRow = {
  id: string; reports: number; method: string; reference: string; paid_on: string; note: string | null;
  created_by_email: string | null; shop: string; invoice: string; amount_minor: number; currency: string; notify: boolean;
};

// "I've paid": the database checks the owner and the open invoice, then RewardCard
// is emailed so someone checks the bank or wallet and records the payment.
export async function reportPayment(_: BillingResult, form: FormData): Promise<BillingResult> {
  const { supabase, merchant, role } = await requireStaffMerchant();
  if (role !== "owner") return { error: "Only the shop's owner can tell us about a payment." };
  const paidOn = String(form.get("paid_on") ?? "");
  const { data, error } = await supabase.rpc("billing_report_payment", {
    p_merchant: merchant.id,
    p_method: String(form.get("method") ?? ""),
    p_reference: String(form.get("reference") ?? "").trim().slice(0, 120),
    p_paid_on: /^\d{4}-\d{2}-\d{2}$/.test(paidOn) ? paidOn : null,
    p_note: String(form.get("note") ?? "").trim().slice(0, 500) || null,
  });
  if (error) return { error: error.message };
  const n = data as NoticeRow;
  // the database says when to email: news only, and not too often across all shops
  const results = !n.notify ? [] : await notifyPaymentNotice({
    id: n.id,
    reports: n.reports,
    merchantId: merchant.id,
    shop: n.shop,
    invoice: n.invoice,
    amount: formatMoney(n.amount_minor, n.currency),
    method: METHOD_NAMES[n.method] ?? n.method,
    reference: n.reference,
    paidOn: n.paid_on,
    note: n.note,
    from: n.created_by_email,
    siteUrl: process.env.SITE_URL ?? null,
  });
  if (n.notify && !results.some((r) => r.sent)) console.warn(`[billing] payment notice ${n.id} saved but not emailed`);
  revalidatePath("/dashboard/billing");
  return { ok: "Thanks. RewardCard will check the payment and switch on your plan, usually within one working day." };
}
