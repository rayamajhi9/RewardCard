import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Merchant = {
  id: string;
  slug: string;
  name: string;
  currency: string;
  timezone: string;
  status: "draft" | "active" | "suspended";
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

// The merchant this staff member works for, or null if they haven't set one up.
export const getStaffMerchant = cache(async () => {
  const { supabase, user } = await requireUser();
  const { data, error } = await supabase
    .from("staff")
    .select("role, outlet_id, merchant:merchants(id, slug, name, currency, timezone, status)")
    .eq("user_id", user.id)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  const merchant = (data?.merchant ?? null) as unknown as Merchant | null;
  const role = (data?.role ?? null) as string | null;
  // the outlet this person is tied to; owners and admins never are
  const outletId = role === "owner" || role === "admin" ? null : ((data?.outlet_id ?? null) as string | null);
  return { supabase, user, role, outletId, merchant };
});

export async function requireStaffMerchant() {
  const ctx = await getStaffMerchant();
  if (!ctx.merchant) redirect("/dashboard/setup");
  return { ...ctx, merchant: ctx.merchant };
}
