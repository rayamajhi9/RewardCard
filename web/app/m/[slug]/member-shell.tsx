import Link from "next/link";
import { CreditCard, Gift, Inbox, Settings, Trophy, type LucideIcon } from "lucide-react";
import { translator, type Lang, type MessageKey } from "@/lib/i18n";

const TABS: readonly (readonly [string, MessageKey, LucideIcon])[] = [
  ["", "tabs.card", CreditCard],
  ["/rewards", "tabs.rewards", Gift],
  ["/inbox", "tabs.inbox", Inbox],
  ["/leaderboard", "tabs.top", Trophy],
  ["/settings", "tabs.settings", Settings],
] as const;

type TabPath = "" | "/rewards" | "/inbox" | "/leaderboard" | "/settings";

function Header({ name, logo, lang }: { name: string; logo?: string | null; lang: Lang }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface">
      <div className="mx-auto flex max-w-md items-center gap-2.5 px-5 py-3">
        {logo ? (
          // a link the shop pasted in Settings; any https host, so a plain img
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" className="size-8 rounded-[var(--radius-control)] object-contain" />
        ) : (
          <span
            aria-hidden
            className="grid size-8 place-items-center rounded-[var(--radius-control)] bg-accent text-sm font-semibold text-on-accent"
          >
            {name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <p className="truncate font-semibold">{name}</p>
        <span className="ml-auto text-xs text-subtle">{translator(lang)("common.rewards")}</span>
      </div>
    </header>
  );
}

export function Shell({
  name,
  logo,
  lang,
  children,
}: {
  name: string;
  logo?: string | null;
  lang: Lang;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen">
      <Header name={name} logo={logo} lang={lang} />
      <main className="mx-auto flex max-w-md flex-col gap-5 px-5 py-6 text-[15px]">{children}</main>
    </div>
  );
}

// App-style bottom tab bar for signed-in members. `unread` puts a count on Inbox.
export function MemberShell({
  name,
  logo,
  slug,
  active,
  unread,
  lang,
  children,
}: {
  name: string;
  logo?: string | null;
  slug: string;
  active: TabPath;
  unread: number;
  lang: Lang;
  children: React.ReactNode;
}) {
  const t = translator(lang);
  return (
    <div className="min-h-screen">
      <Header name={name} logo={logo} lang={lang} />
      <main className="mx-auto flex max-w-md flex-col gap-5 px-5 pt-5 pb-28 text-[15px]">
        {children}
        <div className="flex items-center justify-center gap-2">
          <Link href="/me" className="btn-ghost text-sm">{t("common.allCards")}</Link>
          <form action="/auth/signout" method="post">
            <button className="btn-ghost text-sm">{t("common.signOut")}</button>
          </form>
        </div>
      </main>
      <nav
        aria-label={t("tabs.label")}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] shadow-[var(--shadow-dock)]"
      >
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {TABS.map(([path, labelKey, Icon]) => {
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
                  {isActive && <span aria-hidden className="absolute inset-x-5 top-0 h-[3px] rounded-b bg-accent" />}
                  <span className="relative">
                    <Icon aria-hidden size={20} strokeWidth={isActive ? 2.25 : 1.75} />
                    {path === "/inbox" && unread > 0 && (
                      <span className="absolute -top-1.5 -right-2.5 grid min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] leading-4 font-semibold text-white">
                        {unread > 9 ? "9+" : unread}
                        <span className="sr-only"> {t("tabs.unread")}</span>
                      </span>
                    )}
                  </span>
                  {t(labelKey)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
