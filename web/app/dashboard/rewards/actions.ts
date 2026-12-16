"use server";

import { revalidatePath } from "next/cache";
import { requireStaffMerchant } from "@/lib/session";
import { toMinor } from "@/lib/money";

function parse(form: FormData, currency: string) {
  const name = String(form.get("name") ?? "").trim();
  const description = String(form.get("description") ?? "").trim() || null;
  const kind = String(form.get("kind") ?? "item");
  if (!["item", "percent_off", "amount_off"].includes(kind)) throw new Error("Choose a reward type.");
  const points = Math.floor(Number(form.get("points_cost")));
  const stockRaw = String(form.get("stock") ?? "").trim();
  const stock = stockRaw === "" ? null : Math.floor(Number(stockRaw));
  const valueRaw = String(form.get("value") ?? "").trim();
  let value: number | null = null;
  if (kind === "percent_off") {
    value = Math.floor(Number(valueRaw));
    if (!(value > 0 && value <= 100)) throw new Error("Percent must be between 1 and 100.");
  } else if (kind === "amount_off") {
    value = toMinor(valueRaw, currency);
    if (value <= 0) throw new Error("Enter the amount off.");
  } else if (valueRaw) {
    // a free item's menu price: the till takes it off the bill
    value = toMinor(valueRaw, currency);
    if (value <= 0) value = null;
  }
  const minBillRaw = String(form.get("min_bill") ?? "").trim();
  const min_bill_minor = minBillRaw ? toMinor(minBillRaw, currency) || null : null;
  if (!name) throw new Error("Give the reward a name.");
  if (!(points > 0)) throw new Error("Points needed must be more than 0.");
  if (stock !== null && !(stock >= 0)) throw new Error("Stock must be 0 or more, or empty for unlimited.");
  return { name, description, kind, value, points_cost: points, stock, min_bill_minor };
}

export async function saveReward(_: string | null, form: FormData): Promise<string | null> {
  const { supabase, merchant } = await requireStaffMerchant();
  try {
    const row = parse(form, merchant.currency);
    const id = String(form.get("id") ?? "");
    const { error } = id
      ? await supabase.from("rewards").update(row).eq("id", id).eq("merchant_id", merchant.id)
      : await supabase.from("rewards").insert({ ...row, merchant_id: merchant.id });
    if (error) return error.message;
  } catch (e) {
    return (e as Error).message;
  }
  revalidatePath("/dashboard/rewards");
  return null;
}

export async function toggleReward(form: FormData) {
  const { supabase, merchant } = await requireStaffMerchant();
  const { error } = await supabase
    .from("rewards")
    .update({ active: form.get("active") === "true" })
    .eq("id", String(form.get("id")))
    .eq("merchant_id", merchant.id);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/rewards");
}
