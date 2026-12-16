import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export type Merchant = {
  id: string;
  slug: string;
  name: string;
  currency: string;
  timezone: string;
  status: "draft" | "active" | "suspended";
  country: string;
};

export type SessionUser = { id: string; email: string | null };

// One auth check per request: the layout and the page both ask, and cache() lets
// them share the answer. getClaims() verifies the session token locally when the
// project signs with asymmetric keys, so it usually skips a trip to Supabase Auth.
const currentUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const user: SessionUser | null = claims?.sub
    ? { id: claims.sub, email: typeof claims.email === "string" ? claims.email : null }
    : null;
  return { supabase, user };
});

export async function requireUser(next = "/dashboard") {
  const { supabase, user } = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return { supabase, user };
}

export const MERCHANT_COOKIE = "rc-merchant";

type StaffRow = { role: string; outlet_id: string | null; merchant: Merchant | null };

async function staffRows(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data, error } = await supabase
    .from("staff")
    .select("role, outlet_id, merchant:merchants(id, slug, name, currency, timezone, status, country)")
    .eq("user_id", userId)
    .order("created_at");
  if (error) throw error;
  return ((data ?? []) as unknown as StaffRow[]).filter((r) => r.merchant);
}

// The merchant this staff member is working in, or null if they haven't set one up.
// Someone can work at several shops: the rc-merchant cookie picks one, else the first.
export const getStaffMerchant = cache(async () => {
  const { supabase, user } = await requireUser();
  let rows = await staffRows(supabase, user.id);
  if (rows.length === 0) {
    // invited while already signed in: take up any open invites for this email
    const { data: accepted } = await supabase.rpc("accept_invites");
    if (accepted) rows = await staffRows(supabase, user.id);
  }
  const chosen = (await cookies()).get(MERCHANT_COOKIE)?.value;
  const row = rows.find((r) => r.merchant!.id === chosen) ?? rows[0] ?? null;
  const merchant = row?.merchant ?? null;
  const role = row?.role ?? null;
  // the outlet this person is tied to; owners and admins never are
  const outletId = role === "owner" || role === "admin" ? null : (row?.outlet_id ?? null);
  const merchants = rows.map((r) => ({ id: r.merchant!.id, name: r.merchant!.name, role: r.role }));
  return { supabase, user, role, outletId, merchant, merchants };
});

export async function requireStaffMerchant() {
  const ctx = await getStaffMerchant();
  if (!ctx.merchant) redirect("/dashboard/setup");
  return { ...ctx, merchant: ctx.merchant };
}
