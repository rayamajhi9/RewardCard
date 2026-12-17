import Link from "next/link";
import { requireAdmin } from "@/lib/admin";

export const metadata = { title: { default: "RewardCard admin", template: "%s · RewardCard admin" } };

const LINKS = [
  ["/admin", "Shops"],
  ["/admin/revenue", "Revenue"],
  ["/admin/plans", "Plans and prices"],
  ["/admin/networks", "Networks"],
  ["/admin/audit", "Audit log"],
  ["/admin/admins", "Admins"],
] as const;

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const { user, isOwner } = await requireAdmin();
  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
          <p className="font-semibold">
            RewardCard <span className="badge badge-accent ml-1">Platform admin</span>
          </p>
          <nav aria-label="Admin pages">
            <ul className="flex gap-4 text-sm">
              {LINKS.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className="text-muted hover:text-ink hover:underline">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <p className="ml-auto text-xs text-subtle">
            {user.email} · {isOwner ? "owner" : "support (view only)"} ·{" "}
            <Link href="/dashboard" className="underline">
              My dashboard
            </Link>
          </p>
        </div>
      </header>
      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
