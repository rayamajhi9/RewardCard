import { notFound } from "next/navigation";
import { requireAdmin, STATUS_BADGE } from "@/lib/admin";
import { PageHeader } from "@/components/ui/page-header";
import { formatPoints } from "@/lib/money";
import { AuditList, type AuditRow } from "../../audit-list";
import { StatusForm } from "./status-form";
import { BillingPanel, type AdminBilling } from "./billing-panel";
import type { PaymentNotice } from "@/lib/billing";

type Detail = {
  shop: {
    id: string;
    name: string;
    slug: string;
    status: string;
    plan: string;
    country: string;
    currency: string;
    timezone: string;
    created_at: string;
    legal_name: string | null;
    contact_email: string | null;
    contact_phone: string | null;
  };
  counts: { members: number; bills: number; bills_30d: number };
  outlets: { name: string; status: string }[];
  staff: { email: string; role: string }[];
  audit: AuditRow[];
};

export default async function AdminShop({ params }: PageProps<"/admin/shops/[id]">) {
  const { id } = await params;
  const { supabase, isOwner } = await requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ data, error }, billing, notice] = await Promise.all([
    supabase.rpc("admin_merchant", { p_merchant: id }),
    supabase.rpc("admin_billing", { p_merchant: id }),
    supabase.rpc("billing_payment_notice", { p_merchant: id }),
  ]);
  if (error?.message === "That shop doesn't exist.") notFound();
  if (error) throw new Error(error.message);
  if (billing.error) throw new Error(billing.error.message);
  if (notice.error) throw new Error(notice.error.message);
  const d = data as Detail;
  const s = d.shop;
  const facts: [string, React.ReactNode][] = [
    ["Customer page", `/m/${s.slug}`],
    ["Plan", s.plan],
    ["Country, currency", `${s.country} · ${s.currency}`],
    ["Time zone", s.timezone],
    ["Joined", new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" }).format(new Date(s.created_at))],
    ["Registered name", s.legal_name ?? "—"],
    ["Contact email", s.contact_email ?? "—"],
    ["Contact phone", s.contact_phone ?? "—"],
    ["Members", formatPoints(d.counts.members)],
    ["Bills (30 days / all)", `${formatPoints(d.counts.bills_30d)} / ${formatPoints(d.counts.bills)}`],
  ];
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Shops", href: "/admin" }, { label: s.name }]}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {s.name} <span className={STATUS_BADGE[s.status] ?? "badge badge-neutral"}>{s.status}</span>
          </span>
        }
        description="Shop-level details only. Customer names, contacts and points stay with the shop."
      />
      <section className="panel" aria-labelledby="status-h">
        <div className="panel-head">
          <h2 id="status-h" className="panel-title">
            Status
          </h2>
        </div>
        <div className="panel-pad">
          {isOwner ? (
            <StatusForm id={s.id} current={s.status} />
          ) : (
            <p className="text-sm text-muted">Support admins can view shops. Ask a RewardCard owner to change a shop&apos;s status.</p>
          )}
        </div>
      </section>
      <BillingPanel id={s.id} b={billing.data as AdminBilling} tz={s.timezone} isOwner={isOwner} notice={(notice.data ?? null) as PaymentNotice | null} />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel" aria-labelledby="facts-h">
          <div className="panel-head">
            <h2 id="facts-h" className="panel-title">
              Details
            </h2>
          </div>
          <dl className="divide-y divide-line text-sm">
            {facts.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 px-4 py-2.5">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right break-all">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
        <div className="flex flex-col gap-6">
          <section className="panel" aria-labelledby="staff-h">
            <div className="panel-head">
              <h2 id="staff-h" className="panel-title">
                Staff
              </h2>
            </div>
            <ul className="divide-y divide-line text-sm">
              {d.staff.map((m) => (
                <li key={m.email} className="flex justify-between gap-4 px-4 py-2.5">
                  <span className="break-all">{m.email}</span>
                  <span className="text-muted">{m.role.replace("_", " ")}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="panel" aria-labelledby="outlets-h">
            <div className="panel-head">
              <h2 id="outlets-h" className="panel-title">
                Outlets
              </h2>
            </div>
            <ul className="divide-y divide-line text-sm">
              {d.outlets.map((o, i) => (
                <li key={i} className="flex justify-between gap-4 px-4 py-2.5">
                  <span>{o.name}</span>
                  <span className="text-muted">{o.status}</span>
                </li>
              ))}
              {d.outlets.length === 0 && <li className="px-4 py-2.5 text-muted">No outlets.</li>}
            </ul>
          </section>
        </div>
      </div>
      <section className="panel" aria-labelledby="audit-h">
        <div className="panel-head">
          <h2 id="audit-h" className="panel-title">
            Recent admin actions
          </h2>
        </div>
        <AuditList rows={d.audit} />
      </section>
    </>
  );
}
