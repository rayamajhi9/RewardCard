import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Merchant = {
  id: string;
  slug: string;
  name: string;
  currency: string;
  timezone: string;
};

export async function requireUser(next = "/dashboard") {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return { supabase, user };
}

// The merchant this staff member works for, or null if they haven't set one up.
export async function getStaffMerchant() {
  const { supabase, user } = await requireUser();
  const { data, error } = await supabase
    .from("staff")
    .select("role, merchant:merchants(id, slug, name, currency, timezone)")
    .eq("user_id", user.id)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  const merchant = (data?.merchant ?? null) as unknown as Merchant | null;
  return { supabase, user, role: (data?.role ?? null) as string | null, merchant };
}

export async function requireStaffMerchant() {
  const ctx = await getStaffMerchant();
  if (!ctx.merchant) redirect("/dashboard/setup");
  return { ...ctx, merchant: ctx.merchant };
}
