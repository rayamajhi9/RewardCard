import Link from "next/link";

const TABS = [
  ["", "Card"],
  ["/rewards", "Rewards"],
  ["/inbox", "Inbox"],
  ["/leaderboard", "Top 10"],
  ["/settings", "Settings"],
] as const;

export function Shell({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 px-5 py-8">
      <p className="text-center text-sm font-medium uppercase tracking-widest text-emerald-700">{name}</p>
      {children}
    </main>
  );
}

// Tab bar for signed-in members. `unread` puts a dot on Inbox.
export function MemberShell({
  name,
  slug,
  active,
  unread,
  children,
}: {
  name: string;
  slug: string;
  active: (typeof TABS)[number][0];
  unread: number;
  children: React.ReactNode;
}) {
  return (
    <Shell name={name}>
      <nav aria-label="Member pages" className="flex justify-between gap-1 overflow-x-auto text-sm">
        {TABS.map(([path, label]) => (
          <Link
            key={path}
            href={`/m/${slug}${path}`}
            aria-current={path === active ? "page" : undefined}
            className={`relative whitespace-nowrap rounded-full px-2.5 py-1.5 ${
              path === active ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-100"
            }`}
          >
            {label}
            {path === "/inbox" && unread > 0 && (
              <span className="ml-1 inline-block h-2 w-2 rounded-full bg-red-600 align-middle" aria-label={`${unread} unread`} />
            )}
          </Link>
        ))}
      </nav>
      {children}
      <form action="/auth/signout" method="post" className="text-center">
        <button className="text-sm text-stone-500 underline">Sign out</button>
      </form>
    </Shell>
  );
}
