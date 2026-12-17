"use server";

import { revalidatePath } from "next/cache";
import { requireStaffMerchant } from "@/lib/session";
import { normaliseContact } from "@/lib/phone";

export async function addCustomer(_: string | null, form: FormData): Promise<string | null> {
  const { supabase, merchant } = await requireStaffMerchant();
  const name = String(form.get("name") ?? "").trim();
  const read = normaliseContact(String(form.get("contact") ?? ""), merchant.country);
  if (read.error) return read.error;
  const { error } = await supabase.rpc("enrol_member", { p_merchant: merchant.id, p_name: name, p_contact: read.contact });
  if (error) return error.message;
  revalidatePath("/dashboard/customers");
  return "Customer added. They can earn points at the till now.";
}

// Staff claim a reward for a customer at the counter. The voucher it makes is
// the same one the customer would get by claiming it themselves.
export async function giveReward(
  _: { error?: string; code?: string } | null,
  form: FormData,
): Promise<{ error?: string; code?: string }> {
  const { supabase } = await requireStaffMerchant();
  const membership = String(form.get("membership") ?? "");
  const { data: id, error } = await supabase.rpc("redeem_reward", {
    p_membership: membership,
    p_reward: String(form.get("reward") ?? ""),
  });
  if (error) return { error: error.message === "not enough points" ? "Not enough points for this reward." : error.message };
  const { data } = await supabase.from("redemptions").select("claim_code").eq("id", id as string).maybeSingle();
  revalidatePath(`/dashboard/customers/${membership}`);
  revalidatePath("/dashboard/vouchers");
  return { code: data?.claim_code ?? undefined };
}

// The name this shop uses for the member. The customer's own name, on their
// account, is theirs to change; this one is only seen by this shop's staff.
export async function renameMember(_: { ok?: string; error?: string } | null, form: FormData): Promise<{ ok?: string; error?: string }> {
  const { supabase } = await requireStaffMerchant();
  const membership = String(form.get("membership") ?? "");
  const { error } = await supabase.rpc("set_member_name", {
    p_membership: membership,
    p_name: String(form.get("name") ?? "").trim().slice(0, 120),
  });
  if (error) return { error: error.message };
  revalidatePath(`/dashboard/customers/${membership}`);
  revalidatePath("/dashboard/customers");
  return { ok: "Name saved." };
}
