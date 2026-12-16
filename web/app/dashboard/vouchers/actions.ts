"use server";

import { revalidatePath } from "next/cache";
import { requireStaffMerchant } from "@/lib/session";

export async function claimVoucherCode(_: string | null, form: FormData): Promise<string | null> {
  const { supabase, merchant } = await requireStaffMerchant();
  const code = String(form.get("code") ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{4,16}$/.test(code)) return "Type the code shown on the customer's phone.";
  const { error } = await supabase.rpc("use_voucher", { p_merchant: merchant.id, p_code: code });
  if (error) return error.message;
  revalidatePath("/dashboard/vouchers");
  return `Voucher ${code} marked as used.`;
}

export async function markUsed(form: FormData) {
  const { supabase, merchant } = await requireStaffMerchant();
  const code = String(form.get("code") ?? "");
  const { error } = await supabase.rpc("use_voucher", { p_merchant: merchant.id, p_code: code });
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/vouchers");
  revalidatePath("/dashboard/customers", "layout");
}

export async function cancelVoucher(form: FormData) {
  const { supabase } = await requireStaffMerchant();
  const { error } = await supabase.rpc("cancel_voucher", { p_redemption: String(form.get("id")) });
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/vouchers");
}
