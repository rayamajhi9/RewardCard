"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { startTransition, useEffect, useState } from "react";
import {
  Calculator,
  ChevronsUpDown,
  CreditCard,
  ExternalLink,
  FileSpreadsheet,
  Gift,
  LayoutDashboard,
  Loader2,
  LogOut,
  Check,
  Megaphone,
  Menu as MenuIcon,
  ReceiptText,
  Settings,
  Store,
  SlidersHorizontal,
  Ticket,
  UserCog,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { Menu, menuItemClass } from "@/components/ui/menu";
import { can, ROLE_LABELS, type Permission } from "@/lib/permissions";
import { switchMerchant } from "./switch-action";

export type ShopChoice = { id: string; name: string; role: string };

// One entry per shop this person works at; the current one is ticked.
function ShopSwitcher({ merchants, currentId }: { merchants: ShopChoice[]; currentId?: string }) {
  if (merchants.length < 2) return null;
  return (
    <div className="border-b border-line pb-1 mb-1">
      <p className="px-3 pt-1 pb-1 text-xs text-subtle">Switch shop</p>
      {merchants.map((m) => (
        // called directly, not as a form submit: the menu closes on click and
        // would unmount a form before the browser submits it
        <button
          key={m.id}
          type="button"
          role="menuitem"
          className={menuItemClass}
          aria-current={m.id === currentId ? "true" : undefined}
          onClick={() => {
            if (m.id === currentId) return;
            const fd = new FormData();
            fd.set("merchant", m.id);
            startTransition(() => switchMerchant(fd));
          }}
        >
          <Check aria-hidden size={16} className={m.id === currentId ? "text-accent" : "invisible"} />
          <span className="min-w-0 flex-1 truncate text-left">{m.name}</span>
          <span className="text-xs text-subtle">{ROLE_LABELS[m.role as keyof typeof ROLE_LABELS] ?? m.role}</span>
        </button>
      ))}
    </div>
  );
}

// perm: the permission a role needs to see the item (the database enforces it too)
type Item = { href: string; label: string; icon: LucideIcon; perm?: Permission };

// Grouped by when staff reach for them: all day at the counter, when shaping the
// program, and occasionally for data.
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Counter",
    items: [
      { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
      { href: "/dashboard/till", label: "Till", icon: Calculator, perm: "sell" },
      { href: "/dashboard/customers", label: "Customers", icon: Users },
      { href: "/dashboard/orders", label: "Orders", icon: ReceiptText, perm: "reports" },
      { href: "/dashboard/vouchers", label: "Vouchers", icon: Ticket, perm: "sell" },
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
    title: "Business",
    items: [
      { href: "/dashboard/outlets", label: "Outlets", icon: Store, perm: "outlets" },
      { href: "/dashboard/staff", label: "Staff", icon: UserCog, perm: "staff" },
      { href: "/dashboard/settings", label: "Settings", icon: Settings, perm: "settings" },
      { href: "/dashboard/billing", label: "Billing", icon: CreditCard, perm: "settings" },
    ],
  },
  {
    title: "Data",
    items: [{ href: "/dashboard/data", label: "Import and export", icon: FileSpreadsheet, perm: "data" }],
  },
];

// The four pages staff use at the counter all day, for the phone/tablet dock.
const DOCK = ["/dashboard", "/dashboard/till", "/dashboard/customers", "/dashboard/vouchers"];
const ALL = GROUPS.flatMap((g) => g.items);

// A small spinner inside the link that was just pressed, until the page arrives.
function Pending({ className = "" }: { className?: string }) {
  const { pending } = useLinkStatus();
  return pending ? <Loader2 aria-hidden size={14} className={`animate-spin motion-reduce:animate-none ${className}`} /> : null;
}

function isActive(pathname: string, href: string) {
  return href === "/dashboard" ? pathname === href : pathname === href || pathname.startsWith(href + "/");
}

function NavList({ pathname, role, onNavigate }: { pathname: string; role: string | null; onNavigate?: () => void }) {
  return (
    <div className="flex flex-col gap-5">
      {GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || can(role, i.perm)) }))
        .filter((g) => g.items.length > 0)
        .map((g) => (
        <div key={g.title}>
          <p className="px-3 pb-1.5 text-xs font-medium text-subtle">{g.title}</p>
          <ul className="flex flex-col gap-px">
            {g.items.map(({ href, label, icon: Icon }) => {
              const active = isActive(pathname, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex min-h-10 items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-sm transition-colors ${
                      active
                        ? "bg-accent-soft font-semibold text-accent-hover"
                        : "font-medium text-muted hover:bg-surface-muted hover:text-ink"
                    }`}
                  >
                    {active && <span aria-hidden className="absolute inset-y-2 -left-3 w-[3px] rounded-r bg-accent" />}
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

function Initial({ name, size = "md" }: { name: string; size?: "md" | "sm" }) {
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-[var(--radius-control)] bg-accent font-semibold text-on-accent ${
        size === "md" ? "size-9 text-base" : "size-8 text-sm"
      }`}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

// Account and business switcher-style block at the foot of the sidebar.
function AccountMenu({
  email,
  slug,
  merchantName,
  merchants,
  currentId,
}: {
  email: string;
  slug?: string;
  merchantName: string;
  merchants: ShopChoice[];
  currentId?: string;
}) {
  return (
    <Menu
      label="Account"
      side="top"
      triggerClassName="flex w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2 py-2 text-left hover:bg-surface-muted"
      trigger={
        <>
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-muted text-sm font-semibold text-muted ring-1 ring-line"
          >
            {(email || "?").slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-ink">{email || "Signed in"}</span>
            <span className="block truncate text-xs text-subtle">{merchantName}</span>
          </span>
          <ChevronsUpDown aria-hidden size={16} className="shrink-0 text-subtle" />
        </>
      }
    >
      <ShopSwitcher merchants={merchants} currentId={currentId} />
      {slug && (
        <Link role="menuitem" href={`/m/${slug}`} target="_blank" className={menuItemClass}>
          <ExternalLink aria-hidden size={16} className="text-subtle" /> Open customer page
        </Link>
      )}
      <form action="/auth/signout" method="post">
        <button role="menuitem" className={menuItemClass}>
          <LogOut aria-hidden size={16} className="text-subtle" /> Sign out
        </button>
      </form>
    </Menu>
  );
}

export default function DashboardNav({
  merchantName,
  slug,
  email,
  hasMerchant,
  role,
  merchants = [],
  currentId,
}: {
  merchantName: string;
  slug?: string;
  email: string;
  hasMerchant: boolean;
  role: string | null;
  merchants?: ShopChoice[];
  currentId?: string;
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
    <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5">
      <Initial name={merchantName} />
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-semibold leading-tight text-ink">{merchantName}</span>
        <span className="block text-xs leading-tight text-subtle">RewardCard</span>
      </span>
    </Link>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-[var(--sidebar-width)] flex-col border-r border-line bg-surface lg:flex">
        <div className="px-4 pt-4 pb-3">{brand}</div>
        {hasMerchant && (
          <>
            {can(role, "sell") && (
              <div className="px-3 pb-4">
                <Link href="/dashboard/till" className="btn w-full">
                  <Calculator aria-hidden size={16} /> Record an order
                  <Pending />
                </Link>
              </div>
            )}
            <nav aria-label="Dashboard" className="flex-1 overflow-y-auto px-3 pb-4">
              <NavList pathname={pathname} role={role} />
            </nav>
          </>
        )}
        <div className="mt-auto border-t border-line p-2">
          <AccountMenu email={email} slug={slug} merchantName={merchantName} merchants={merchants} currentId={currentId} />
        </div>
      </aside>

      {/* Phone and tablet top bar */}
      <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2.5 lg:hidden">
        {brand}
        <button
          type="button"
          className="btn-quiet"
          aria-expanded={open}
          aria-controls="dash-drawer"
          onClick={() => setOpen(true)}
        >
          <MenuIcon aria-hidden size={18} />
          Menu
        </button>
      </header>

      {open && (
        <div className="no-print fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu" id="dash-drawer">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-ink/45" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col gap-5 overflow-y-auto bg-surface px-3 py-4 shadow-[var(--shadow-float)]">
            <div className="flex items-center justify-between px-2">
              <span className="font-semibold">Menu</span>
              <button type="button" className="btn-quiet px-2" aria-label="Close menu" onClick={() => setOpen(false)} autoFocus>
                <X aria-hidden size={18} />
              </button>
            </div>
            {hasMerchant && <NavList pathname={pathname} role={role} onNavigate={() => setOpen(false)} />}
            <div className="mt-auto flex flex-col gap-1 border-t border-line pt-3 text-sm">
              <p className="truncate px-3 pb-1 text-xs text-subtle" title={email}>
                Signed in as {email}
              </p>
              <ShopSwitcher merchants={merchants} currentId={currentId} />
              {slug && (
                <Link href={`/m/${slug}`} target="_blank" className={menuItemClass}>
                  <ExternalLink aria-hidden size={16} className="text-subtle" /> Open customer page
                </Link>
              )}
              <form action="/auth/signout" method="post">
                <button className={menuItemClass}>
                  <LogOut aria-hidden size={16} className="text-subtle" /> Sign out
                </button>
              </form>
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
          {ALL.filter((i) => DOCK.includes(i.href) && (!i.perm || can(role, i.perm))).map(({ href, label, icon: Icon }) => {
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
                {active && <span aria-hidden className="absolute inset-x-6 top-0 h-[3px] rounded-b bg-accent" />}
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
