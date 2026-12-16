import { getStaffMerchant } from "@/lib/session";
import DashboardNav from "./dashboard-nav";

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const { merchant, user } = await getStaffMerchant();
  return (
    <div className="min-h-screen lg:pl-[var(--sidebar-width)] print:pl-0">
      <DashboardNav
        merchantName={merchant?.name ?? "RewardCard"}
        slug={merchant?.slug}
        email={user.email ?? ""}
        hasMerchant={Boolean(merchant)}
      />
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-24 sm:px-6 lg:px-10 lg:py-10 print:p-0">
        {children}
      </main>
    </div>
  );
}
