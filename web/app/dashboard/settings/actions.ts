"use server";

import { revalidatePath } from "next/cache";
import { requireStaffMerchant } from "@/lib/session";
import { can } from "@/lib/permissions";
import { COUNTRIES, brandColorProblem } from "@/lib/brand";
import { isLang } from "@/lib/i18n";

export type SaveResult = { error?: string; ok?: string } | null;

const text = (form: FormData, k: string) => String(form.get(k) ?? "").trim();

async function update(patch: Record<string, unknown>, okText: string): Promise<SaveResult> {
  const { supabase, merchant, role } = await requireStaffMerchant();
  if (!can(role, "settings")) return { error: "Only owners and admins can change settings." };
  const { data, error } = await supabase.from("merchants").update(patch).eq("id", merchant.id).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Nothing was saved. Check that you are still an owner or admin." };
  revalidatePath("/", "layout");
  return { ok: okText };
}

export async function saveProfile(_: SaveResult, form: FormData): Promise<SaveResult> {
  const name = text(form, "name");
  const country = text(form, "country").toUpperCase();
  const email = text(form, "contact_email");
  if (!name) return { error: "Enter the business name." };
  if (name.length > 120) return { error: "Keep the business name under 120 characters." };
  if (!(COUNTRIES as readonly string[]).includes(country)) return { error: "Choose a country from the list." };
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter a valid contact email." };
  return update(
    {
      name,
      legal_name: text(form, "legal_name") || null,
      country,
      contact_email: email || null,
      contact_phone: text(form, "contact_phone") || null,
    },
    "Business details saved.",
  );
}

export async function saveBranding(_: SaveResult, form: FormData): Promise<SaveResult> {
  const color = text(form, "brand_color").toLowerCase();
  const logo = text(form, "logo_url");
  const cardName = text(form, "card_name");
  if (color) {
    const problem = brandColorProblem(color);
    if (problem) return { error: problem };
  }
  if (logo && !/^https:\/\/\S+$/.test(logo)) return { error: "The logo must be an https:// link to an image." };
  if (cardName.length > 60) return { error: "Keep the card name under 60 characters." };
  const lang = text(form, "default_language") || "en";
  if (!isLang(lang)) return { error: "Choose a language from the list." };
  return update(
    { brand_color: color || null, logo_url: logo || null, card_name: cardName || null, default_language: lang },
    "Card branding saved.",
  );
}

export async function saveProgramme(_: SaveResult, form: FormData): Promise<SaveResult> {
  const capRaw = text(form, "max_redeem_pct");
  const cap = capRaw === "" ? null : Math.floor(Number(capRaw));
  if (cap !== null && !(cap >= 1 && cap <= 100)) return { error: "The points limit must be between 1 and 100%, or empty for no limit." };
  const loss = text(form, "reward_value_loss");
  if (loss !== "warn" && loss !== "block") return { error: "Choose what happens when a reward is worth more than the bill." };
  return update({ max_redeem_pct: cap, reward_value_loss: loss }, "Programme settings saved.");
}

export async function saveDirectory(_: SaveResult, form: FormData): Promise<SaveResult> {
  const listed = form.get("listed") === "on";
  return update({ listed }, listed ? "Your shop is listed in the directory." : "Your shop is no longer listed in the directory.");
}

export async function activateShop(): Promise<SaveResult> {
  const { supabase, merchant, role } = await requireStaffMerchant();
  if (!can(role, "settings")) return { error: "Only owners and admins can open the shop." };
  const { error } = await supabase.rpc("activate_merchant", { p_merchant: merchant.id });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "Your shop is open. Customers can now join." };
}

// ---------------------------------------------------------------- network (Phase 6)
// The database checks the role, the plan, the currency and one-network-at-a-time.

export async function applyToNetwork(_: SaveResult, form: FormData): Promise<SaveResult> {
  const { supabase, merchant } = await requireStaffMerchant();
  const { error } = await supabase.rpc("network_apply", { p_merchant: merchant.id, p_network: text(form, "network").slice(0, 64) });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/settings");
  return { ok: "Application sent. The network's admins decide; you'll see their answer here." };
}

export async function leaveNetwork(): Promise<SaveResult> {
  const { supabase, merchant } = await requireStaffMerchant();
  const { error } = await supabase.rpc("network_leave", { p_merchant: merchant.id });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/settings");
  return { ok: "Done. Your shop is no longer in the network." };
}
