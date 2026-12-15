"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function joinProgram(form: FormData) {
  const slug = String(form.get("slug") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("join_merchant", { p_slug: slug });
  if (error) throw new Error(error.message);
  revalidatePath(`/m/${slug}`);
}
