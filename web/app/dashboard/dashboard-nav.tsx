"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Calculator,
  Loader2,
  ExternalLink,
  FileSpreadsheet,
  Gift,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  ReceiptText,
  SlidersHorizontal,
  Ticket,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

type Item = { href: string; label: string; icon: LucideIcon };

const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Counter",
    items: [
      { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
      { href: "/dashboard/till", label: "Till", icon: Calculator },
      { href: "/dashboard/customers", label: "Customers", icon: Users },
      { href: "/dashboard/orders", label: "Orders", icon: ReceiptText },
      { href: "/dashboard/vouchers", label: "Vouchers", icon: Ticket },
    ],
  },
  {
    title: "Program",
    items: [
      { href: "/dashboard/rewards", label: "Rewards", icon: Gift },
      { href: "/dashboard/offers", label: "Offers", icon: Megaphone },
      { href: "/dashboard/rules", label: "Earning rules", icon: SlidersHorizontal },
    ],
  },
  {
    title: "Data",
    items: [{ href: "/dashboard/data", label: "Import & export", icon: FileSpreadsheet }],
  },
];

// The four pages staff use at the counter all day, for the phone/tablet dock.
const DOCK = ["/dashboard", "/dashboard/till", "/dashboard/customers", "/dashboard/vouchers"];
const ALL = GROUPS.flatMap((g) => g.items);

// A small spinner inside the link that was just pressed, until the page arrives.
function Pending({ className = "" }: { className?: string }) {
  const { pending } = useLinkStatus();
  return pending ? (
    <Loader2 aria-hidden size={14} className={`animate-spin motion-reduce:animate-none ${className}`} />
  ) : null;
}

function isActive(pathname: string, href: string) {
  return href === "/dashboard" ? pathname === href : pathname === href || pathname.startsWith(href + "/");
}

function NavList({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <div className="flex flex-col gap-5">
      {GROUPS.map((g) => (
        <div key={g.title}>
          <p className="px-3 pb-1 text-xs font-medium uppercase tracking-wide text-subtle">{g.title}</p>
          <ul className="flex flex-col gap-0.5">
            {g.items.map(({ href, label, icon: Icon }) => {
              const active = isActive(pathname, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
                      active ? "bg-accent-soft text-accent-hover" : "text-muted hover:bg-surface-muted hover:text-ink"
                    }`}
                  >
                    <Icon aria-hidden size={18} strokeWidth={active ? 2.25 : 1.75} />
                    {label}
                    <Pending className="ml-auto text-subtle" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Account({ email, slug }: { email: string; slug?: string }) {
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-4 text-sm">
      {slug && (
        <Link href={`/m/${slug}`} className="flex items-center gap-2 px-3 text-muted hover:text-ink" target="_blank">
          <ExternalLink aria-hidden size={16} /> Customer page
        </Link>
      )}
      <p className="truncate px-3 text-xs text-subtle" title={email}>
        {email}
      </p>
      <form action="/auth/signout" method="post">
        <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-muted hover:bg-surface-muted hover:text-ink">
          <LogOut aria-hidden size={16} /> Sign out
        </button>
      </form>
    </div>
  );
}

export default function DashboardNav({
  merchantName,
  slug,
  email,
  hasMerchant,
}: {
  merchantName: string;
  slug?: string;
  email: string;
  hasMerchant: boolean;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // close the drawer with Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const brand = (
    <Link href="/dashboard" className="flex items-center gap-2 font-semibold text-ink">
      <span aria-hidden className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-sm text-on-accent">
        {merchantName.slice(0, 1).toUpperCase()}
      </span>
      <span className="truncate">{merchantName}</span>
    </Link>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 hidden w-[var(--sidebar-width)] flex-col gap-6 border-r border-line bg-surface px-3 py-5 lg:flex">
        <div className="px-2">{brand}</div>
        {hasMerchant && (
          <>
            <Link href="/dashboard/till" className="btn mx-1">
              <Calculator aria-hidden size={16} /> Record an order
              <Pending />
            </Link>
            <nav aria-label="Dashboard" className="flex-1 overflow-y-auto">
              <NavList pathname={pathname} />
            </nav>
          </>
        )}
        <div className={hasMerchant ? "" : "mt-auto"}>
          <Account email={email} slug={slug} />
        </div>
      </aside>

      {/* Phone and tablet top bar */}
      <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 py-3 backdrop-blur lg:hidden">
        {brand}
        <button
          type="button"
          className="btn-quiet"
          aria-expanded={open}
          aria-controls="dash-drawer"
          onClick={() => setOpen(true)}
        >
          <Menu aria-hidden size={18} />
          Menu
        </button>
      </header>

      {open && (
        <div className="no-print fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu" id="dash-drawer">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col gap-5 overflow-y-auto bg-surface px-3 py-4 shadow-xl">
            <div className="flex items-center justify-between px-2">
              <span className="font-semibold">Menu</span>
              <button type="button" className="btn-quiet px-2" aria-label="Close menu" onClick={() => setOpen(false)} autoFocus>
                <X aria-hidden size={18} />
              </button>
            </div>
            {hasMerchant && <NavList pathname={pathname} onNavigate={() => setOpen(false)} />}
            <div className="mt-auto">
              <Account email={email} slug={slug} />
            </div>
          </div>
        </div>
      )}

      {/* Phone and tablet bottom dock */}
      {hasMerchant && (
        <nav
          aria-label="Quick links"
          className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] shadow-[var(--shadow-dock)] lg:hidden"
        >
          {ALL.filter((i) => DOCK.includes(i.href)).map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium active:bg-surface-muted ${
                  active ? "text-accent" : "text-muted hover:text-ink"
                }`}
              >
                <Icon aria-hidden size={20} strokeWidth={active ? 2.25 : 1.75} />
                {label}
                <Pending className="absolute top-1.5 right-1/4" />
              </Link>
            );
          })}
        </nav>
      )}
    </>
  );
}
