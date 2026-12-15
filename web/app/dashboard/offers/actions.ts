"use server";

import { revalidatePath } from "next/cache";
import { requireStaffMerchant } from "@/lib/session";
import { zonedToUtc } from "@/lib/time";

export async function createOffer(_: string | null, form: FormData): Promise<string | null> {
  const { supabase, merchant } = await requireStaffMerchant();
  const title = String(form.get("title") ?? "").trim();
  const body = String(form.get("body") ?? "").trim() || null;
  const start = String(form.get("starts_on") ?? "");
  const end = String(form.get("ends_on") ?? "");
  if (!title) return "Give the offer a title.";
  if (title.length > 120) return "Keep the title under 120 characters.";
  if (body && body.length > 1000) return "Keep the details under 1000 characters.";
  let startsAt: Date, endsAt: Date;
  try {
    startsAt = zonedToUtc(start, "00:00", merchant.timezone);
    endsAt = zonedToUtc(end, "23:59", merchant.timezone);
  } catch {
    return "Choose a start and end date.";
  }
  if (endsAt <= startsAt) return "The end date must be on or after the start date.";
  const { error } = await supabase.from("offers").insert({
    merchant_id: merchant.id,
    title,
    body,
    show_popup: form.get("show_popup") === "on",
    starts_at: startsAt.toISOString(),
    ends_at: endsAt.toISOString(),
  });
  if (error) return error.message;
  revalidatePath("/dashboard/offers");
  return null;
}

export async function endOffer(form: FormData) {
  const { supabase, merchant } = await requireStaffMerchant();
  const id = String(form.get("id"));
  const { data } = await supabase.from("offers").select("starts_at").eq("id", id).maybeSingle();
  const now = new Date();
  // ends_at must stay after starts_at; a scheduled offer is ended by pulling both back
  const patch =
    data && new Date(data.starts_at) >= now
      ? { starts_at: new Date(now.getTime() - 60_000).toISOString(), ends_at: now.toISOString() }
      : { ends_at: now.toISOString() };
  const { error } = await supabase.from("offers").update(patch).eq("id", id).eq("merchant_id", merchant.id);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/offers");
}
