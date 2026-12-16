import Link from "next/link";
import { getStaffMerchant } from "@/lib/session";
import { can } from "@/lib/permissions";
import DashboardNav from "./dashboard-nav";

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const { merchant, user, role, merchants } = await getStaffMerchant();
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
                <Link href="/dashboard/settings" className="font-medium underline">
                  Open it in Settings
                </Link>
              ) : (
                "An owner or admin can open it."
              )}
            </span>
          </p>
        )}
        {merchant?.status === "suspended" && (
          <p className="no-print notice notice-danger mb-5" role="alert">
            This shop is suspended: sales and new members are paused. Contact RewardCard support.
          </p>
        )}
        {children}
      </main>
    </div>
  );
}
