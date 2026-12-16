"use server";

import { revalidatePath } from "next/cache";
import { requireStaffMerchant } from "@/lib/session";
import { BASES, type Basis } from "@/lib/engine";
import { toMinor } from "@/lib/money";

// Rules are never edited in place: the old one is closed and a new one opened,
// so points already given keep pointing at the rule that gave them.
async function closeRule(id: string) {
  const { supabase, merchant } = await requireStaffMerchant();
  const { error } = await supabase
    .from("earning_rules")
    .update({ active_to: new Date().toISOString() })
    .eq("id", id)
    .eq("merchant_id", merchant.id);
  if (error) throw new Error(error.message);
}

function parse(form: FormData, currency: string) {
  const kind = String(form.get("kind")) as Basis;
  const basis = BASES.find((b) => b.kind === kind);
  if (!basis) throw new Error("Unknown rule type");
  const minRaw = String(form.get("min") ?? "");
  const min = basis.money ? toMinor(minRaw, currency) : Math.floor(Number(minRaw));
  const points = Math.floor(Number(form.get("points")));
  const rate = Math.floor(Number(form.get("redeem_rate")));
  if (!Number.isFinite(min) || min < 0) throw new Error("Threshold must be 0 or more");
  if (!Number.isFinite(points) || points < 0) throw new Error("Points must be 0 or more");
  if (!Number.isFinite(rate) || rate <= 0) throw new Error("Redeem rate must be more than 0");
  return { kind, params: { min, points, redeem_rate: rate } };
}

export async function saveRule(_: string | null, form: FormData): Promise<string | null> {
  try {
    const { supabase, merchant } = await requireStaffMerchant();
    const rule = parse(form, merchant.currency);
    const replaces = String(form.get("replaces") ?? "");
    if (replaces) await closeRule(replaces);
    const { error } = await supabase.from("earning_rules").insert({ merchant_id: merchant.id, ...rule });
    if (error) return error.message;
    revalidatePath("/dashboard", "layout");
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

export async function removeRule(form: FormData) {
  await closeRule(String(form.get("id")));
  revalidatePath("/dashboard", "layout");
}

export async function saveWelcome(form: FormData) {
  const { supabase, merchant } = await requireStaffMerchant();
  const points = Math.max(0, Math.floor(Number(form.get("points")) || 0));
  const current = String(form.get("current") ?? "");
  if (current) await closeRule(current);
  if (points > 0) {
    const { error } = await supabase
      .from("earning_rules")
      .insert({ merchant_id: merchant.id, kind: "signup", params: { points } });
    if (error) throw new Error(error.message);
  }
  revalidatePath("/dashboard/rules");
}
