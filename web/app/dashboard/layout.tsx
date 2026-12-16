import Link from "next/link";
import { getStaffMerchant } from "@/lib/session";
import { can } from "@/lib/permissions";
import { billsWarning, daysLeft, lastDay, type Entitlements } from "@/lib/billing";
import DashboardNav from "./dashboard-nav";

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const { supabase, merchant, user, role, merchants } = await getStaffMerchant();
  // why RewardCard suspended the shop, for its staff only; and the plan, for owners and admins
  const [note, ent] = await Promise.all([
    merchant?.status === "suspended" ? supabase.rpc("staff_status_note", { p_merchant: merchant.id }) : null,
    merchant && can(role, "settings") ? supabase.rpc("entitlements", { p_merchant: merchant.id }) : null,
  ]);
  const suspendedWhy = (note?.data as string | null) ?? null;
  const plan = (ent?.data as Entitlements | null) ?? null;
  const tz = merchant?.timezone ?? "UTC";
  const trialEnding = plan?.state === "trialing" && daysLeft(plan.period_end) <= 7;
  const bills = plan ? billsWarning(plan) : null;
  return (
    <div className="min-h-screen lg:pl-[var(--sidebar-width)] print:pl-0">
      <DashboardNav
        merchantName={merchant?.name ?? "RewardCard"}
        slug={merchant?.slug}
        email={user.email ?? ""}
        hasMerchant={Boolean(merchant)}
        role={role}
        merchants={merchants}
        currentId={merchant?.id}
      />
      <main id="main" className="mx-auto max-w-7xl px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-12 print:p-0">
        {merchant?.status === "draft" && (
          <p className="no-print notice notice-warning mb-5" role="status">
            <span>
              Customers can&apos;t join yet: your shop is still being set up.{" "}
              {can(role, "settings") ? (
                <Link href="/dashboard/onboarding" className="font-medium underline">
                  Finish setting up
                </Link>
              ) : (
                "An owner or admin can open it."
              )}
            </span>
          </p>
        )}
        {merchant?.status === "suspended" && (
          <p className="no-print notice notice-danger mb-5" role="alert">
            This shop is suspended: sales and new members are paused.
            {suspendedWhy ? ` Reason from RewardCard: “${suspendedWhy}”.` : ""} Contact RewardCard support.
          </p>
        )}
        {trialEnding && plan && (
          <p className="no-print notice notice-warning mb-5" role="status">
            <span>
              Your free {plan.plan_name} trial ends on {lastDay(plan.period_end, tz)}.{" "}
              <Link href="/dashboard/billing" className="font-medium underline">
                Choose a plan
              </Link>{" "}
              to keep it, or you&apos;ll move to Free.
            </span>
          </p>
        )}
        {plan?.state === "past_due" && (
          <p className="no-print notice notice-danger mb-5" role="alert">
            <span>
              Payment due: your {plan.plan_name} plan moves to Free after {lastDay(plan.grace_until, tz)}.{" "}
              <Link href="/dashboard/billing" className="font-medium underline">
                Renew on the Billing page
              </Link>
            </span>
          </p>
        )}
        {bills && (
          <p className="no-print notice notice-warning mb-5" role="status">
            <span>
              {bills}{" "}
              <Link href="/dashboard/billing" className="font-medium underline">
                See plans
              </Link>
            </span>
          </p>
        )}
        {children}
      </main>
    </div>
  );
}
