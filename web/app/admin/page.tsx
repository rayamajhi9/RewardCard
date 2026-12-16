import Link from "next/link";
import { Search } from "lucide-react";
import { requireAdmin, STATUS_BADGE } from "@/lib/admin";
import { PageHeader } from "@/components/ui/page-header";
import { formatPoints } from "@/lib/money";

export const metadata = { title: "Shops" };

const PAGE = 50;

type Shop = {
  id: string;
  name: string;
  slug: string;
  status: string;
  plan: string;
  country: string;
  currency: string;
  created_at: string;
  owner_email: string | null;
  members: number;
  staff: number;
  outlets: number;
  bills_30d: number;
  total: number;
};

export default async function AdminShops({ searchParams }: PageProps<"/admin">) {
  const { supabase } = await requireAdmin();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const status = typeof sp.status === "string" && ["draft", "active", "suspended"].includes(sp.status) ? sp.status : "";
  const page = Math.max(1, Math.floor(Number(sp.page) || 1));
  const { data, error } = await supabase.rpc("admin_merchants", {
    p_search: q || null,
    p_status: status || null,
    p_limit: PAGE,
    p_offset: (page - 1) * PAGE,
  });
  if (error) throw new Error(error.message);
  const shops = (data ?? []) as Shop[];
  const total = shops[0]?.total ?? 0;
  const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });
  const link = (p: number) => `/admin?${new URLSearchParams({ ...(q && { q }), ...(status && { status }), page: String(p) })}`;

  return (
    <>
      <PageHeader title="Shops" description="Every shop on RewardCard. Open one to see its details or change its status." />
      <form className="flex flex-wrap items-end gap-3" role="search">
        <div className="min-w-56 flex-1">
          <label className="label" htmlFor="a-q">
            Name, link or owner email
          </label>
          <input id="a-q" name="q" defaultValue={q} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="a-status">
            Status
          </label>
          <select id="a-status" name="status" defaultValue={status} className="input">
            <option value="">Any</option>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>
        <button className="btn">
          <Search aria-hidden size={16} /> Search
        </button>
      </form>
      <section className="panel" aria-label="Shops">
        <div className="overflow-x-auto">
          <table className="table table-stack">
            <thead>
              <tr>
                <th scope="col">Shop</th>
                <th scope="col">Status</th>
                <th scope="col">Owner</th>
                <th scope="col">Country</th>
                <th scope="col" className="text-right">Members</th>
                <th scope="col" className="text-right">Bills, 30 days</th>
                <th scope="col">Joined</th>
              </tr>
            </thead>
            <tbody>
              {shops.map((s) => (
                <tr key={s.id}>
                  <td data-label="Shop">
                    <Link href={`/admin/shops/${s.id}`} className="font-medium text-accent hover:underline">
                      {s.name}
                    </Link>
                    <span className="block text-xs text-subtle">/m/{s.slug}</span>
                  </td>
                  <td data-label="Status">
                    <span className={STATUS_BADGE[s.status] ?? "badge badge-neutral"}>{s.status}</span>
                  </td>
                  <td data-label="Owner" className="break-all">
                    {s.owner_email ?? "—"}
                  </td>
                  <td data-label="Country">
                    {s.country} · {s.currency}
                  </td>
                  <td data-label="Members" className="text-right tabular-nums">
                    {formatPoints(s.members)}
                  </td>
                  <td data-label="Bills, 30 days" className="text-right tabular-nums">
                    {formatPoints(s.bills_30d)}
                  </td>
                  <td data-label="Joined">{day.format(new Date(s.created_at))}</td>
                </tr>
              ))}
              {shops.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-muted">
                    No shops match.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      {total > PAGE && (
        <nav aria-label="Pages" className="flex items-center justify-between text-sm">
          <span className="text-muted">
            {formatPoints((page - 1) * PAGE + 1)}–{formatPoints(Math.min(page * PAGE, total))} of {formatPoints(total)}
          </span>
          <span className="flex gap-2">
            {page > 1 && (
              <Link className="btn-quiet btn-sm" href={link(page - 1)}>
                Previous
              </Link>
            )}
            {page * PAGE < total && (
              <Link className="btn-quiet btn-sm" href={link(page + 1)}>
                Next
              </Link>
            )}
          </span>
        </nav>
      )}
    </>
  );
}
