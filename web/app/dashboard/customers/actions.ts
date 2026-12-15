"use server";

import { revalidatePath } from "next/cache";
import { requireStaffMerchant } from "@/lib/session";

export async function addCustomer(_: string | null, form: FormData): Promise<string | null> {
  const { supabase, merchant } = await requireStaffMerchant();
  const name = String(form.get("name") ?? "").trim();
  const contact = String(form.get("contact") ?? "").trim();
  if (!contact) return "Enter an email or phone number.";
  const { error } = await supabase.rpc("enrol_member", { p_merchant: merchant.id, p_name: name, p_contact: contact });
  if (error) return error.message;
  revalidatePath("/dashboard/customers");
  return "Added.";
}
