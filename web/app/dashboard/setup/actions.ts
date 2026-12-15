"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";

export async function createMerchant(_: string | null, form: FormData): Promise<string | null> {
  const { supabase } = await requireUser();
  const name = String(form.get("name") ?? "").trim();
  const slug = String(form.get("slug") ?? "").trim().toLowerCase();
  const currency = String(form.get("currency") ?? "NPR").trim().toUpperCase();
  if (!name) return "Enter your business name.";
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) return "Link name: 3 to 40 lowercase letters, numbers or dashes.";
  const { error } = await supabase.rpc("create_merchant", { p_name: name, p_slug: slug, p_currency: currency });
  if (error) return error.code === "23505" ? "That link name is taken." : error.message;
  redirect("/dashboard");
}
