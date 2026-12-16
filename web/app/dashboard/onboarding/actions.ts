"use server";

import { cookies } from "next/headers";
import { timeZones } from "@/lib/time-zones";
import { redirect } from "next/navigation";
import { MERCHANT_COOKIE, requireUser } from "@/lib/session";
import { COUNTRIES } from "@/lib/brand";
import { isCurrency } from "@/lib/currencies";

// Onboarding step 1: create the shop. Currency is fixed from here on, so it is
// asked together with the name, link, country and time zone.
export async function createMerchant(_: string | null, form: FormData): Promise<string | null> {
  const { supabase } = await requireUser();
  const name = String(form.get("name") ?? "").trim();
  const slug = String(form.get("slug") ?? "").trim().toLowerCase();
  const currency = String(form.get("currency") ?? "NPR").trim().toUpperCase();
  const country = String(form.get("country") ?? "NP").trim().toUpperCase();
  const timezone = String(form.get("timezone") ?? "Asia/Kathmandu").trim();
  if (!name) return "Enter your business name.";
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) return "Link name: 3 to 40 lowercase letters, numbers or dashes.";
  if (!isCurrency(currency)) return "Choose a currency from the list.";
  if (!(COUNTRIES as readonly string[]).includes(country)) return "Choose a country from the list.";
  if (!timeZones().includes(timezone)) return "Choose a time zone from the list.";
  const { data: id, error } = await supabase.rpc("create_merchant", { p_name: name, p_slug: slug, p_currency: currency });
  if (error) return error.code === "23505" ? "That link name is taken." : error.message;
  const { error: upd } = await supabase.from("merchants").update({ country, timezone }).eq("id", id as string);
  if (upd) return upd.message;
  // open the dashboard on the new shop, even if this person already works elsewhere
  (await cookies()).set(MERCHANT_COOKIE, id as string, { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 365 });
  redirect("/dashboard/onboarding?step=2");
}
