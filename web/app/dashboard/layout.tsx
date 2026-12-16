import { getStaffMerchant } from "@/lib/session";
import DashboardNav from "./dashboard-nav";

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const { merchant, user, role } = await getStaffMerchant();
  return (
    <div className="min-h-screen lg:pl-[var(--sidebar-width)] print:pl-0">
      <DashboardNav
        merchantName={merchant?.name ?? "RewardCard"}
        slug={merchant?.slug}
        email={user.email ?? ""}
        hasMerchant={Boolean(merchant)}
        role={role}
      />
      <main id="main" className="mx-auto max-w-7xl px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-12 print:p-0">
        {children}
      </main>
    </div>
  );
}
