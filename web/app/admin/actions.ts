"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";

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
