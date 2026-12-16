import Link from "next/link";
import { CreditCard, Gift, Inbox, Settings, Trophy, type LucideIcon } from "lucide-react";

const TABS: readonly (readonly [string, string, LucideIcon])[] = [
  ["", "Card", CreditCard],
  ["/rewards", "Rewards", Gift],
  ["/inbox", "Inbox", Inbox],
  ["/leaderboard", "Top 10", Trophy],
  ["/settings", "Settings", Settings],
] as const;

type TabPath = "" | "/rewards" | "/inbox" | "/leaderboard" | "/settings";

function Header({ name }: { name: string }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
      <div className="mx-auto flex max-w-md items-center gap-2 px-5 py-3">
        <span aria-hidden className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-sm font-semibold text-on-accent">
          {name.slice(0, 1).toUpperCase()}
        </span>
        <p className="truncate font-semibold">{name}</p>
        <span className="ml-auto text-xs font-medium uppercase tracking-wide text-subtle">Rewards</span>
      </div>
    </header>
  );
}

export function Shell({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <Header name={name} />
      <main className="mx-auto flex max-w-md flex-col gap-5 px-5 py-6">{children}</main>
    </div>
  );
}

// App-style bottom tab bar for signed-in members. `unread` puts a count on Inbox.
export function MemberShell({
  name,
  slug,
  active,
  unread,
  children,
}: {
  name: string;
  slug: string;
  active: TabPath;
  unread: number;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen">
      <Header name={name} />
      <main className="mx-auto flex max-w-md flex-col gap-5 px-5 pt-6 pb-28">
        {children}
        <form action="/auth/signout" method="post" className="text-center">
          <button className="text-sm text-muted underline hover:text-ink">Sign out</button>
        </form>
      </main>
      <nav
        aria-label="Member pages"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] shadow-[var(--shadow-dock)]"
      >
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {TABS.map(([path, label, Icon]) => {
            const isActive = path === active;
            return (
              <li key={path}>
                <Link
                  href={`/m/${slug}${path}`}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-accent ${
                    isActive ? "text-accent" : "text-muted hover:text-ink"
                  }`}
                >
                  {isActive && <span aria-hidden className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-accent" />}
                  <span className="relative">
                    <Icon aria-hidden size={20} strokeWidth={isActive ? 2.25 : 1.75} />
                    {path === "/inbox" && unread > 0 && (
                      <span className="absolute -top-1.5 -right-2.5 grid min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] leading-4 font-semibold text-white">
                        {unread > 9 ? "9+" : unread}
                        <span className="sr-only"> unread</span>
                      </span>
                    )}
                  </span>
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
