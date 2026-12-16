"use server";

import { revalidatePath } from "next/cache";
import { requireStaffMerchant } from "@/lib/session";
import { zonedToUtc } from "@/lib/time";

export type RewardOption = {
  id: string;
  name: string;
  kind: "item" | "percent_off" | "amount_off";
  value: number | null;
  points_cost: number;
  discount_minor: number;
  value_lost_minor: number;
  min_bill_minor: number | null;
  status: "available" | "locked" | "out_of_stock" | "min_bill" | "bill_too_small";
  needs: number;
  unlocked_by_visit: boolean;
};

export type VoucherOption = {
  id: string;
  code: string;
  reward_id: string;
  name: string;
  kind: RewardOption["kind"];
  discount_minor: number;
  expires_at: string | null;
};

export type SaleQuote = {
  membership_id: string;
  gross_minor: number;
  redeem_rate: number;
  prior_points: number;
  reward_id: string | null;
  voucher_id: string | null;
  reward_name: string | null;
  reward_cost: number;
  reward_discount_minor: number;
  value_lost_minor: number;
  points_redeemed: number;
  points_discount_minor: number;
  discount_minor: number;
  net_minor: number;
  earned: Record<string, { rule_id: string; points: number }>;
  earned_total: number;
  points_after: number;
  max_points: number;
  max_points_discount_minor: number;
  visits_after: number;
  rewards: RewardOption[];
  vouchers: VoucherOption[];
  expired: { code: string; name: string; expires_at: string; points_returned: boolean }[];
  unlocks: { id: string; name: string; points_cost: number }[];
  quote_hash: string;
};

export type SaleResult = {
  order_id: string;
  external_ref: string;
  duplicate: boolean;
  net_minor: number;
  reward_name: string | null;
  points_redeemed: number;
  earned_total: number;
  points_after: number;
  unlocks: { id: string; name: string; points_cost: number }[] | null;
};

export type CommitInput = {
  membership: string;
  grossMinor: number;
  ref: string;
  outlet: string | null;
  reward: string | null;
  voucher: string | null;
  redeem: number;
  quoteHash: string;
  date?: string;
  time?: string;
};

export async function commitSale(
  input: CommitInput,
): Promise<{ ok?: SaleResult; error?: string; stale?: boolean }> {
  const { supabase, merchant } = await requireStaffMerchant();
  if (!input.membership) return { error: "Choose a customer." };
  if (!(input.grossMinor > 0)) return { error: "Enter the bill amount." };
  // date and time are the shop's wall clock, read in the merchant's time zone
  let orderedAt: string | null = null;
  try {
    orderedAt = input.date ? zonedToUtc(input.date, input.time ?? "", merchant.timezone).toISOString() : null;
  } catch (e) {
    return { error: (e as Error).message };
  }
  const { data, error } = await supabase.rpc("commit_sale", {
    p_merchant: merchant.id,
    p_membership: input.membership,
    p_gross_minor: input.grossMinor,
    p_external_ref: input.ref,
    p_reward: input.reward,
    p_voucher: input.voucher,
    p_redeem_points: input.redeem,
    p_quote_hash: input.quoteHash,
    p_outlet: input.outlet,
    p_ordered_at: orderedAt,
  });
  if (error) {
    if (error.message.includes("stale_quote")) return { stale: true, error: "The balance changed. Check the new numbers and confirm again." };
    return { error: error.message };
  }
  revalidatePath("/dashboard", "layout");
  return { ok: data as SaleResult };
}

export async function voidSale(orderId: string): Promise<{ error?: string }> {
  const { supabase } = await requireStaffMerchant();
  const { error } = await supabase.rpc("void_sale", { p_order: orderId });
  if (error) return { error: error.message };
  revalidatePath("/dashboard", "layout");
  return {};
}
