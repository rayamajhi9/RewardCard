"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";

export type NetworkResult = { ok?: string; error?: string } | null;

const OK: Record<string, string> = {
  approve: "Shop approved. It is now in the network.",
  reject: "Application turned down. The shop sees your reason.",
  suspend: "Shop suspended. The shop sees your reason.",
  reinstate: "Shop reinstated.",
};

// Network admins (and RewardCard owners) decide on a shop. The database checks who may.
export async function decideShop(_: NetworkResult, form: FormData): Promise<NetworkResult> {
  const { supabase } = await requireUser("/network");
  const decision = String(form.get("decision") ?? "");
  const { error } = await supabase.rpc("network_decide_shop", {
    p_network_shop: String(form.get("id") ?? "").slice(0, 64),
    p_decision: decision,
    p_reason: String(form.get("reason") ?? "").trim().slice(0, 600) || null,
  });
  if (error) return { error: error.message };
  revalidatePath("/network", "layout");
  revalidatePath("/admin/networks", "layout");
  return { ok: OK[decision] ?? "Saved." };
}
