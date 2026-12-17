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

const PAGE = 1000;

// Every member of the shop, fetched in pages of 1,000 (the API's row limit).
// For exports only: screens use searchMembers, which pages in SQL.
export async function listMembers(supabase: SupabaseClient, merchantId: string): Promise<MemberRow[]> {
  const out: MemberRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("memberships")
      .select("id, shop_name, points_balance, lifetime_spend_minor, visit_count, created_at, customer:customers(id, name, email, phone)")
      .eq("merchant_id", merchantId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    // the shop's own name for the member comes first
    type Raw = MemberRow & { shop_name: string | null };
    for (const r of data as unknown as Raw[]) {
      const { shop_name, ...row } = r;
      out.push({ ...row, customer: row.customer ? { ...row.customer, name: shop_name || row.customer.name } : row.customer });
    }
    if (data.length < PAGE) return out;
  }
}

export type MemberSort = "recent" | "points" | "spend" | "visits";

// One page of members matching a name, email or phone search (search_members).
export async function searchMembers(
  supabase: SupabaseClient,
  merchantId: string,
  opts: { q?: string; sort?: MemberSort; limit?: number; offset?: number; id?: string } = {},
): Promise<{ rows: MemberRow[]; total: number }> {
  const { data, error } = await supabase.rpc("search_members", {
    p_merchant: merchantId,
    p_query: opts.q || null,
    p_sort: opts.sort ?? "recent",
    p_limit: opts.limit ?? 50,
    p_offset: opts.offset ?? 0,
    p_membership: opts.id ?? null,
  });
  if (error) throw error;
  const rows = (data ?? []) as SearchRow[];
  return { rows: rows.map(toMemberRow), total: rows[0]?.total_count ?? 0 };
}

export type SearchRow = {
  id: string;
  customer_id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  points_balance: number;
  lifetime_spend_minor: number;
  visit_count: number;
  created_at: string;
  total_count: number;
};

export function toMemberRow(r: SearchRow): MemberRow {
  return {
    id: r.id,
    points_balance: r.points_balance,
    lifetime_spend_minor: r.lifetime_spend_minor,
    visit_count: r.visit_count,
    created_at: r.created_at,
    customer: { id: r.customer_id, name: r.name, email: r.email, phone: r.phone },
  };
}

// Every row a query returns, fetched in pages of 1,000.
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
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
