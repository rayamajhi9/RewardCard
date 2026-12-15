import Link from "next/link";
import { getStaffMerchant } from "@/lib/session";

const NAV = [
  ["/dashboard", "Overview"],
  ["/dashboard/till", "Till"],
  ["/dashboard/customers", "Customers"],
  ["/dashboard/orders", "Orders"],
  ["/dashboard/vouchers", "Vouchers"],
  ["/dashboard/rewards", "Rewards"],
  ["/dashboard/offers", "Offers"],
  ["/dashboard/rules", "Rules"],
  ["/dashboard/data", "Import & export"],
] as const;

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const { merchant, user } = await getStaffMerchant();
  return (
    <div className="min-h-screen">
      <header className="no-print border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-3">
          <Link href="/dashboard" className="font-semibold">
            {merchant?.name ?? "RewardCard"}
          </Link>
          {merchant && (
            <nav className="flex flex-wrap gap-4 text-sm text-stone-600">
              {NAV.map(([href, label]) => (
                <Link key={href} href={href} className="hover:text-stone-900">
                  {label}
                </Link>
              ))}
            </nav>
          )}
          <form action="/auth/signout" method="post" className="ml-auto flex items-center gap-3 text-sm text-stone-500">
            <span>{user.email}</span>
            <button className="btn-quiet">Sign out</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  );
}
