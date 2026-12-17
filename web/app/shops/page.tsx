import Link from "next/link";
import { Search, Store } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { translator } from "@/lib/i18n";
import { requestLang } from "@/lib/i18n/server";

export const metadata = { title: "Find a shop" };

type Shop = { slug: string; name: string; logo_url: string | null; brand_color: string | null; city: string | null; total_count: number };
const PAGE = 30;

// The public directory: active shops that chose "List my shop" in Settings.
export default async function ShopsPage({ searchParams }: PageProps<"/shops">) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim().slice(0, 80) ?? "";
  const q = one(sp.q);
  const city = one(sp.city);
  const page = Math.max(1, Math.min(100, Math.floor(Number(one(sp.page)) || 1)));
  const lang = await requestLang({});
  const t = translator(lang);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("shop_directory", {
    p_query: q || null,
    p_city: city || null,
    p_limit: PAGE,
    p_offset: (page - 1) * PAGE,
  });
  if (error) throw error;
  const shops = (data ?? []) as Shop[];
  const total = shops[0]?.total_count ?? 0;
  const more = page < 100 && page * PAGE < total;
  const link = (p: number) => `/shops?${new URLSearchParams({ ...(q && { q }), ...(city && { city }), page: String(p) })}`;

  return (
    <main lang={lang} className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-1">
        <Link href="/" className="text-sm font-semibold text-accent">
          RewardCard
        </Link>
        <h1 className="text-2xl font-semibold">{t("shops.title")}</h1>
        <p className="text-sm text-muted">{t("shops.intro")}</p>
      </header>
      <form className="grid gap-3 sm:grid-cols-[1fr_12rem_auto]" role="search">
        <div>
          <label className="label" htmlFor="shops-q">
            {t("shops.name")}
          </label>
          <input id="shops-q" name="q" type="search" defaultValue={q} maxLength={80} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="shops-city">
            {t("shops.city")}
          </label>
          <input id="shops-city" name="city" type="search" defaultValue={city} maxLength={80} className="input" />
        </div>
        <button className="btn self-end">
          <Search aria-hidden size={16} /> {t("shops.search")}
        </button>
      </form>
      {shops.length === 0 ? (
        <p className="panel px-4 py-8 text-center text-sm text-muted">{q || city ? t("shops.noMatch") : t("shops.none")}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2" aria-label={t("shops.title")}>
          {shops.map((s) => (
            <li key={s.slug} className="panel flex items-center gap-3 p-4">
              {s.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.logo_url} alt="" className="size-12 shrink-0 rounded-md object-cover" />
              ) : (
                <span
                  aria-hidden
                  className="flex size-12 shrink-0 items-center justify-center rounded-md bg-accent text-on-accent"
                  style={s.brand_color ? { backgroundColor: s.brand_color } : undefined}
                >
                  <Store size={20} />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{s.name}</p>
                <p className="truncate text-xs text-subtle">{s.city ?? "\u00a0"}</p>
              </div>
              <Link href={`/m/${s.slug}`} className="btn-quiet btn-sm shrink-0" aria-label={t("shops.openLabel", { shop: s.name })}>
                {t("shops.open")}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || more) && (
        <nav className="flex justify-between text-sm" aria-label={t("shops.pages")}>
          {page > 1 ? <Link href={link(page - 1)} className="btn-quiet btn-sm">{t("shops.prev")}</Link> : <span />}
          {more && <Link href={link(page + 1)} className="btn-quiet btn-sm">{t("shops.next")}</Link>}
        </nav>
      )}
    </main>
  );
}
