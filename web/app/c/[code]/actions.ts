"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type CheckInResult = { error?: string; points?: number; already?: boolean } | null;

export async function checkIn(_: CheckInResult, form: FormData): Promise<CheckInResult> {
  const code = String(form.get("code") ?? "").slice(0, 32);
  const slug = String(form.get("slug") ?? "");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("check_in", { p_checkin_code: code });
  if (error) return { error: error.message };
  const row = (data as { points_earned: number; already_today: boolean }[] | null)?.[0];
  if (slug) revalidatePath(`/m/${slug}`, "layout");
  revalidatePath("/me");
  return { points: row?.points_earned ?? 0, already: row?.already_today ?? false };
}
