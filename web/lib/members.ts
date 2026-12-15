import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type MemberRow = {
  id: string;
  points_balance: number;
  lifetime_spend_minor: number;
  visit_count: number;
  created_at: string;
  customer: { id: string; name: string | null; email: string | null; phone: string | null } | null;
};

export async function listMembers(supabase: SupabaseClient, merchantId: string): Promise<MemberRow[]> {
  const { data, error } = await supabase
    .from("memberships")
    .select("id, points_balance, lifetime_spend_minor, visit_count, created_at, customer:customers(id, name, email, phone)")
    .eq("merchant_id", merchantId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as unknown as MemberRow[];
}

export function memberLabel(m: MemberRow): string {
  const c = m.customer;
  return [c?.name, c?.email ?? c?.phone].filter(Boolean).join(" · ") || "Unnamed member";
}

export async function listRules(supabase: SupabaseClient, merchantId: string) {
  const { data, error } = await supabase
    .from("earning_rules")
    .select("id, kind, params, active_from, active_to")
    .eq("merchant_id", merchantId)
    .lte("active_from", new Date().toISOString())
    .or(`active_to.is.null,active_to.gt.${new Date().toISOString()}`);
  if (error) throw error;
  return data;
}
