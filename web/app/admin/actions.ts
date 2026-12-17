"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { toMinor } from "@/lib/money";

export type AdminResult = { ok?: string; error?: string } | null;
const text = (form: FormData, k: string, max: number) => String(form.get(k) ?? "").trim().slice(0, max);

// The database checks the admin role and writes the audit row; these only pass input on.
export async function setShopStatus(_: AdminResult, form: FormData): Promise<AdminResult> {
  const { supabase } = await requireAdmin();
  const id = text(form, "id", 64);
  const status = text(form, "status", 20);
  const { error } = await supabase.rpc("admin_set_merchant_status", {
    p_merchant: id,
    p_status: status,
    p_reason: text(form, "reason", 600),
  });
  if (error) return { error: error.message };
  revalidatePath("/admin", "layout");
  return { ok: status === "suspended" ? "Shop suspended." : status === "active" ? "Shop reactivated." : "Shop set back to draft." };
}

export async function grantAdmin(_: AdminResult, form: FormData): Promise<AdminResult> {
  const { supabase } = await requireAdmin();
  const email = text(form, "email", 200).toLowerCase();
  const role = text(form, "role", 20);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter a valid email address." };
  const { error } = await supabase.rpc("admin_grant", { p_email: email, p_role: role });
  if (error) return { error: error.message };
  revalidatePath("/admin/admins");
  return { ok: `${email} is now ${role === "owner" ? "an owner" : "support"}.` };
}

export async function revokeAdmin(form: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("admin_revoke", { p_user: text(form, "user", 64) });
  if (error) return { error: error.message };
  revalidatePath("/admin/admins");
  return { ok: true };
}

// ---------------------------------------------------------------- billing (Phase 4)
// Amounts are typed in whole units and converted with the currency's own decimals.


function done(path: string, ok: string, error?: { message: string } | null): AdminResult {
  if (error) return { error: error.message };
  revalidatePath(path, "layout");
  return { ok };
}

export async function recordPayment(_: AdminResult, form: FormData): Promise<AdminResult> {
  const { supabase } = await requireAdmin();
  const id = text(form, "id", 64);
  const paid = text(form, "paid_on", 10);
  const { error } = await supabase.rpc("admin_record_payment", {
    p_merchant: id,
    p_method: text(form, "method", 20),
    p_reference: text(form, "reference", 120),
    p_paid_at: /^\d{4}-\d{2}-\d{2}$/.test(paid) ? `${paid}T12:00:00Z` : null,
    p_note: text(form, "note", 500) || null,
  });
  return done(`/admin/shops/${id}`, "Payment recorded. The shop's plan is updated.", error);
}

export async function refundPayment(_: AdminResult, form: FormData): Promise<AdminResult> {
  const { supabase } = await requireAdmin();
  const id = text(form, "id", 64);
  const paymentId = text(form, "payment", 64);
  // the currency comes from the stored payment, never from the form
  const { data: billing, error: readError } = await supabase.rpc("admin_billing", { p_merchant: id });
  if (readError) return { error: readError.message };
  const payment = ((billing as { payments?: { id: string; currency: string }[] } | null)?.payments ?? []).find((p) => p.id === paymentId);
  if (!payment) return { error: "That payment wasn't found for this shop." };
  let amount: number;
  try {
    amount = toMinor(text(form, "amount", 20), payment.currency);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Enter a valid amount." };
  }
  const { error } = await supabase.rpc("admin_refund_payment", {
    p_payment: paymentId,
    p_amount_minor: amount,
    p_reference: text(form, "reference", 120),
    p_reason: text(form, "reason", 500),
  });
  return done(`/admin/shops/${id}`, "Refund recorded.", error);
}

export async function givePlan(_: AdminResult, form: FormData): Promise<AdminResult> {
  const { supabase } = await requireAdmin();
  const id = text(form, "id", 64);
  const until = text(form, "until", 10);
  const { error } = await supabase.rpc("admin_set_plan", {
    p_merchant: id,
    p_plan: text(form, "plan", 10),
    p_until: /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : null,
    p_reason: text(form, "reason", 500),
  });
  return done(`/admin/shops/${id}`, "Plan changed.", error);
}

export async function savePrice(_: AdminResult, form: FormData): Promise<AdminResult> {
  const { supabase } = await requireAdmin();
  const currency = text(form, "currency", 3).toUpperCase();
  let amount: number;
  try {
    amount = toMinor(text(form, "amount", 20), currency);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Enter a valid amount." };
  }
  const { error } = await supabase.rpc("admin_set_price", {
    p_plan: text(form, "plan", 10),
    p_currency: currency,
    p_interval: text(form, "interval", 5),
    p_amount_minor: amount,
    p_active: form.get("active") === "on",
    p_reason: text(form, "reason", 500),
  });
  return done("/admin/plans", "Price saved. New invoices use it.", error);
}

export async function savePromotion(_: AdminResult, form: FormData): Promise<AdminResult> {
  const { supabase } = await requireAdmin();
  const kind = text(form, "kind", 10);
  const currency = text(form, "currency", 3).toUpperCase();
  let value: number;
  try {
    value = kind === "amount" ? toMinor(text(form, "value", 20), currency) : Number(text(form, "value", 5));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Enter a valid discount." };
  }
  if (!Number.isInteger(value) || value <= 0) return { error: "Enter the discount as a whole number above 0." };
  const until = text(form, "valid_until", 10);
  const maxUses = text(form, "max_uses", 6);
  if (maxUses && !/^[1-9]\d*$/.test(maxUses)) return { error: "Enter the number of uses as a whole number, or leave it empty for no limit." };
  const { error } = await supabase.rpc("admin_save_promotion", {
    p_code: text(form, "code", 30),
    p_kind: kind,
    p_value: value,
    p_currency: kind === "amount" ? currency : null,
    p_periods: Math.max(1, Math.floor(Number(text(form, "periods", 2)) || 1)),
    p_valid_until: /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : null,
    p_max_uses: maxUses ? Number(maxUses) : null,
    p_active: form.get("active") === "on",
    p_reason: text(form, "reason", 500),
  });
  return done("/admin/plans", "Promo code saved.", error);
}

// a limit field: empty means no limit; otherwise a whole number of 1 or more
function limitValue(form: FormData, k: string): number | null | undefined {
  const v = text(form, k, 9);
  if (!v) return null;
  return /^[1-9]\d*$/.test(v) ? Number(v) : undefined;
}

export async function savePlan(_: AdminResult, form: FormData): Promise<AdminResult> {
  const { supabase } = await requireAdmin();
  const values = ["max_outlets", "max_staff", "max_members", "max_bills_month"].map((k) => limitValue(form, k));
  if (values.some((v) => v === undefined)) return { error: "Enter each limit as a whole number of 1 or more, or leave it empty for no limit." };
  const [outlets, staff, members, bills] = values;
  const { error } = await supabase.rpc("admin_save_plan", {
    p_code: text(form, "code", 10),
    p_max_outlets: outlets,
    p_max_staff: staff,
    p_max_members: members,
    p_max_bills_month: bills,
    p_full_history: form.get("full_history") === "on",
    p_reason: text(form, "reason", 500),
  });
  return done("/admin/plans", "Plan saved. Every shop on it has the new limits now.", error);
}

export async function dismissNotice(_: AdminResult, form: FormData): Promise<AdminResult> {
  const { supabase } = await requireAdmin();
  const id = text(form, "id", 64);
  const { error } = await supabase.rpc("admin_dismiss_payment_notice", {
    p_notice: text(form, "notice", 64),
    p_reason: text(form, "reason", 300),
  });
  return done(`/admin/shops/${id}`, "Sent. The shop sees your reason on its Billing page.", error);
}
