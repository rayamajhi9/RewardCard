"use server";

import { revalidatePath } from "next/cache";
import { requireStaffMerchant } from "@/lib/session";
import { can } from "@/lib/permissions";

export type OutletResult = { error?: string; ok?: string } | null;

const text = (form: FormData, k: string, max: number) => String(form.get(k) ?? "").trim().slice(0, max);

// Add an outlet, or edit one (id in the form). Owners and admins edit any outlet;
// an outlet manager may edit their own (the database checks both).
export async function saveOutlet(_: OutletResult, form: FormData): Promise<OutletResult> {
  const { supabase, merchant, role, outletId } = await requireStaffMerchant();
  const id = text(form, "id", 64);
  const own = role === "outlet_manager" && id !== "" && id === outletId;
  if (!can(role, "outlets") && !own) return { error: "Only owners and admins can change outlets." };
  const name = text(form, "name", 80);
  if (!name) return { error: "Give the outlet a name." };
  const status = text(form, "status", 10) || "active";
  if (!["active", "paused", "closed"].includes(status)) return { error: "Choose a status." };
  const email = text(form, "email", 200);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter a valid email." };
  const row = {
    name,
    status,
    phone: text(form, "phone", 40) || null,
    email: email || null,
    timezone: text(form, "timezone", 64) || null,
    address: {
      line1: text(form, "line1", 120) || undefined,
      line2: text(form, "line2", 120) || undefined,
      city: text(form, "city", 80) || undefined,
      region: text(form, "region", 80) || undefined,
      postcode: text(form, "postcode", 20) || undefined,
    },
  };
  const { data, error } = id
    ? await supabase.from("outlets").update(row).eq("id", id).eq("merchant_id", merchant.id).select("id")
    : await supabase.from("outlets").insert({ ...row, merchant_id: merchant.id }).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Nothing was saved. You may not have access to this outlet." };
  revalidatePath("/dashboard/outlets");
  revalidatePath("/dashboard/till");
  return { ok: id ? "Outlet saved." : "Outlet added." };
}

// Owners and admins replace an outlet's check-in code; printed posters stop working.
export async function newCheckinCode(form: FormData): Promise<{ error?: string }> {
  const { supabase } = await requireStaffMerchant();
  const outlet = text(form, "outlet", 64);
  const { error } = await supabase.rpc("new_checkin_code", { p_outlet: outlet });
  if (error) return { error: error.message };
  revalidatePath(`/dashboard/outlets/${outlet}/poster`);
  return {};
}
