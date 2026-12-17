"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { toMinor } from "@/lib/money";
import type { AdminResult } from "../actions";

const text = (form: FormData, k: string, max: number) => String(form.get(k) ?? "").trim().slice(0, max);
const done = (ok: string, error?: { message: string } | null): AdminResult => {
  if (error) return { error: error.message };
  revalidatePath("/admin/networks", "layout");
  return { ok };
};

// The database checks the RewardCard owner role and writes the audit row.
export async function createNetwork(_: AdminResult, form: FormData): Promise<AdminResult> {
  const { supabase } = await requireAdmin();
  const currency = text(form, "currency", 3).toUpperCase();
  let value: number;
  try {
    value = toMinor(text(form, "value", 20), currency);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Enter what 100 points are worth." };
  }
  const { error } = await supabase.rpc("admin_create_network", {
    p_name: text(form, "name", 80),
    p_slug: text(form, "slug", 40).toLowerCase(),
    p_currency: currency,
    p_value_per_100_points_minor: value,
    p_admin_email: text(form, "email", 200) || null,
  });
  return done("Network created as a draft. Open it when its admins are ready.", error);
}

export async function setNetworkStatus(_: AdminResult, form: FormData): Promise<AdminResult> {
  const { supabase } = await requireAdmin();
  const status = text(form, "status", 20);
  const { error } = await supabase.rpc("admin_set_network_status", {
    p_network: text(form, "id", 64),
    p_status: status,
    p_reason: text(form, "reason", 600),
  });
  return done(status === "active" ? "The network is open to shops." : `The network is ${status}.`, error);
}

export async function setNetworkAdmin(_: AdminResult, form: FormData): Promise<AdminResult> {
  const { supabase } = await requireAdmin();
  const email = text(form, "email", 200).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter a valid email address." };
  const role = text(form, "role", 10);
  const { error } = await supabase.rpc("admin_set_network_admin", {
    p_network: text(form, "id", 64),
    p_email: email,
    p_role: role,
  });
  return done(`${email} is now a network ${role}.`, error);
}

export async function removeNetworkAdmin(form: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("admin_remove_network_admin", {
    p_network: text(form, "id", 64),
    p_user: text(form, "user", 64),
  });
  if (error) return { error: error.message };
  revalidatePath("/admin/networks", "layout");
  return { ok: true };
}
