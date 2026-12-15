"use server";

import { revalidatePath } from "next/cache";
import { requireStaffMerchant } from "@/lib/session";
import { toMinor } from "@/lib/money";
import { zonedToUtc } from "@/lib/time";

export type Quote = {
  gross_minor: number;
  redeem_rate: number;
  max_bill_points: number;
  prior_points: number;
  earned: Record<string, { rule_id: string; points: number }>;
  earned_total: number;
  points_redeemed: number;
  discount_minor: number;
  net_minor: number;
  points_after: number;
  lifetime_after_minor: number;
  visits_after: number;
};

export async function quoteOrder(membershipId: string, gross: string, redeem: number) {
  const { supabase } = await requireStaffMerchant();
  let grossMinor: number;
  try {
    grossMinor = toMinor(gross || 0);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const { data, error } = await supabase.rpc("quote_order", {
    p_membership: membershipId,
    p_gross_minor: grossMinor,
    p_redeem_points: Math.max(0, Math.floor(redeem || 0)),
  });
  if (error) return { error: error.message };
  return { quote: data as Quote };
}

export type RecordResult = { error?: string; ok?: { ref: string; quote: Quote } };

export async function recordOrder(_: RecordResult | null, form: FormData): Promise<RecordResult> {
  const { supabase, merchant } = await requireStaffMerchant();
  const membershipId = String(form.get("membership") ?? "");
  const ref = String(form.get("ref") ?? "").trim();
  const date = String(form.get("date") ?? "");
  const time = String(form.get("time") ?? "");
  const redeem = Math.max(0, Math.floor(Number(form.get("redeem") ?? 0) || 0));
  if (!membershipId) return { error: "Choose a customer." };
  let grossMinor: number;
  try {
    grossMinor = toMinor(String(form.get("gross") ?? ""));
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (grossMinor <= 0) return { error: "Enter the bill amount." };
  // date and time are the shop's wall clock, read in the merchant's time zone
  let orderedAt: string | null = null;
  try {
    orderedAt = date ? zonedToUtc(date, time, merchant.timezone).toISOString() : null;
  } catch (e) {
    return { error: (e as Error).message };
  }
  const { data: quote, error: qErr } = await supabase.rpc("quote_order", {
    p_membership: membershipId,
    p_gross_minor: grossMinor,
    p_redeem_points: redeem,
  });
  if (qErr) return { error: qErr.message };
  const { error } = await supabase.rpc("record_order", {
    p_merchant: merchant.id,
    p_membership: membershipId,
    p_amount_minor: grossMinor,
    p_external_ref: ref,
    p_outlet: null,
    p_redeem_points: redeem,
    p_ordered_at: orderedAt,
  });
  if (error) return { error: error.message };
  revalidatePath("/dashboard", "layout");
  return { ok: { ref: ref || "(auto)", quote: quote as Quote } };
}
