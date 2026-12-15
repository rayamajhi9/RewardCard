"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function joinProgram(_: string | null, form: FormData): Promise<string | null> {
  const slug = String(form.get("slug") ?? "");
  const name = String(form.get("name") ?? "").trim();
  if (!name) return "Please enter your name.";
  const supabase = await createClient();
  const { error } = await supabase.rpc("join_merchant", { p_slug: slug, p_name: name });
  if (error) return error.message;
  revalidatePath(`/m/${slug}`);
  return null;
}
