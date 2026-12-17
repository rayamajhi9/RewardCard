"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type DeleteResult = { error?: string } | null;

// "Delete my account": the database checks the typed word, removes the person
// and closes their cards; then this browser is signed out.
export async function deleteAccount(_prev: DeleteResult, form: FormData): Promise<DeleteResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_my_account", {
    p_confirm: String(form.get("confirm") ?? "").trim().slice(0, 20),
  });
  if (error) return { error: error.message };
  // the database already ended every session; this clears this browser's cookies
  await supabase.auth.signOut({ scope: "local" });
  redirect("/me/deleted");
}
