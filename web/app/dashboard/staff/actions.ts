"use server";

import { revalidatePath } from "next/cache";
import { notifyStaffInvite } from "@/lib/providers/notifier";
import { requireStaffMerchant } from "@/lib/session";
import { can } from "@/lib/permissions";

export type StaffResult = { error?: string; ok?: string } | null;

const ROLES = ["owner", "admin", "outlet_manager", "cashier", "staff"];
const text = (form: FormData, k: string, max: number) => String(form.get(k) ?? "").trim().slice(0, max);

// The database decides who may give which role (invite_staff, set_staff_role,
// remove_staff); these actions only shape the input and pass its messages on.
export async function inviteStaff(_: StaffResult, form: FormData): Promise<StaffResult> {
  const { supabase, merchant, role, user } = await requireStaffMerchant();
  if (!can(role, "staff")) return { error: "Your role can't invite staff." };
  const email = text(form, "email", 200).toLowerCase();
  const newRole = text(form, "role", 20);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter a valid email address." };
  if (!ROLES.includes(newRole)) return { error: "Choose a role." };
  const outlet = text(form, "outlet", 64) || null;
  const { error } = await supabase.rpc("invite_staff", {
    p_merchant: merchant.id,
    p_email: email,
    p_role: newRole,
    p_outlet: outlet,
  });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/staff");
  // The invite is saved either way; the email is a courtesy on top. It needs
  // SITE_URL (links never come from the request's Host header) and at most 20 invites from this shop in a day, so the form can't be used
  // to send mail in bulk from our domain.
  const siteUrl = process.env.SITE_URL;
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await supabase
    .from("staff_invites")
    .select("id", { count: "exact", head: true })
    .eq("merchant_id", merchant.id)
    .gte("created_at", since);
  const mail =
    siteUrl && (count ?? 0) <= 20
      ? await notifyStaffInvite({
          merchantId: merchant.id,
          email,
          shop: merchant.name,
          role: newRole,
          invitedBy: user.email ?? null,
          siteUrl,
        })
      : { sent: false as const };
  return mail.sent
    ? { ok: `Invite sent to ${email}. They join when they sign in with that email within 7 days.` }
    : { ok: `Invite saved. Ask ${email} to sign in at this site with that email within 7 days.` };
}

export async function changeRole(_: StaffResult, form: FormData): Promise<StaffResult> {
  const { supabase } = await requireStaffMerchant();
  const newRole = text(form, "role", 20);
  if (!ROLES.includes(newRole)) return { error: "Choose a role." };
  const { error } = await supabase.rpc("set_staff_role", {
    p_staff: text(form, "id", 64),
    p_role: newRole,
    p_outlet: text(form, "outlet", 64) || null,
  });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/staff");
  return { ok: "Role saved." };
}

export async function removeStaff(form: FormData): Promise<StaffResult> {
  const { supabase } = await requireStaffMerchant();
  const { error } = await supabase.rpc("remove_staff", { p_staff: text(form, "id", 64) });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/staff");
  return null;
}

export async function revokeInvite(form: FormData): Promise<StaffResult> {
  const { supabase } = await requireStaffMerchant();
  const { error } = await supabase.rpc("revoke_invite", { p_invite: text(form, "id", 64) });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/staff");
  return null;
}
