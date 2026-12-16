import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";

// The platform admin area. Anyone who isn't a RewardCard admin gets a 404, so the
// area isn't advertised. The database checks again in every admin_* function.
export const requireAdmin = cache(async () => {
  const { supabase, user } = await requireUser("/admin");
  const [{ data: admin }, { data: owner }] = await Promise.all([
    supabase.rpc("is_platform_admin"),
    supabase.rpc("is_platform_admin", { p_role: "owner" }),
  ]);
  if (!admin) notFound();
  return { supabase, user, isOwner: Boolean(owner) };
});

export const STATUS_BADGE: Record<string, string> = {
  active: "badge badge-success",
  draft: "badge badge-neutral",
  suspended: "badge badge-danger",
};
