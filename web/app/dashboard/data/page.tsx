import { Download, FileJson, FileSpreadsheet } from "lucide-react";
import { requireStaffMerchant } from "@/lib/session";
import { can } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import ImportForm from "./import-form";
import PhoneFixForm from "./phone-fix-form";
import { formatPhone } from "@/lib/phone";

type PhoneRow = {
  membership_id: string;
  customer_id: string;
  name: string | null;
  phone: string;
  suggestion: string | null;
  editable: boolean;
};

export const metadata = { title: "Import and export" };

const SAMPLE = "/dashboard/data/export/sample";

const EXPORTS = [
  { href: "/dashboard/data/export/orders", label: "Orders", note: "One row per bill, CSV", icon: FileSpreadsheet },
  { href: "/dashboard/data/export/customers", label: "Customers", note: "Balances and totals, CSV", icon: FileSpreadsheet },
  { href: "/dashboard/data/export/all", label: "Everything", note: "Full backup, JSON", icon: FileJson },
];

export default async function DataPage() {
  const { supabase, merchant, role } = await requireStaffMerchant();
  const canImport = can(role, "data");
  const phones: PhoneRow[] = canImport
    ? ((await supabase.rpc("phone_review", { p_merchant: merchant.id })).data ?? [])
    : [];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        crumbs={[{ label: "Data" }, { label: "Import and export" }]}
        title="Import and export"
        description="Spreadsheets for Excel, Google Sheets or your accountant, and bulk import of past bills."
      />
      {canImport && (
      <section className="panel" aria-labelledby="export-h">
        <div className="panel-head">
          <h2 id="export-h" className="panel-title">
            Export
          </h2>
        </div>
        <ul className="grid divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {EXPORTS.map(({ href, label, note, icon: Icon }) => (
            <li key={href}>
              <a href={href} className="group flex items-center gap-3 px-4 py-4 hover:bg-surface-muted sm:px-5">
                <Icon aria-hidden size={20} className="shrink-0 text-subtle" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{label}</span>
                  <span className="block text-xs text-subtle">{note}</span>
                </span>
                <Download aria-hidden size={16} className="text-subtle group-hover:text-accent" />
              </a>
            </li>
          ))}
        </ul>
      </section>
      )}
      {phones.length > 0 && (
        <section className="panel" aria-labelledby="phones-h">
          <div className="panel-head">
            <h2 id="phones-h" className="panel-title">
              Phone numbers to fix
            </h2>
          </div>
          <div className="panel-pad flex flex-col gap-3">
            <p className="max-w-2xl text-sm text-muted">
              These numbers are not in international form, so customers can&apos;t sign in with them and SMS can&apos;t reach
              them. Check each one and save it with its country code.
              {phones.length >= 1000 && " Showing the first 1,000; fix these and the rest appear."}
            </p>
            <div className="overflow-x-auto">
              <table className="table table-stack">
                <thead>
                  <tr>
                    <th scope="col">Customer</th>
                    <th scope="col">Saved as</th>
                    <th scope="col">Fix</th>
                  </tr>
                </thead>
                <tbody>
                  {phones.map((p) => (
                    <tr key={p.membership_id}>
                      <td data-label="Customer">{p.name || "Unnamed member"}</td>
                      <td data-label="Saved as" className="tabular-nums">
                        {p.phone}
                      </td>
                      <td data-label="Fix">
                        {p.editable ? (
                          <PhoneFixForm customer={p.customer_id} suggestion={p.suggestion ? formatPhone(p.suggestion) : null} />
                        ) : (
                          <span className="text-sm text-subtle">
                            This customer belongs to more than one shop or signs in themselves, so it can&apos;t be changed here. Contact RewardCard support.
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
      <section className="panel" aria-labelledby="import-h">
        <div className="panel-head">
          <h2 id="import-h" className="panel-title">
            Import past orders
          </h2>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download from a route handler */}
          <a className="btn-quiet btn-sm" href={SAMPLE}>
            <Download aria-hidden size={14} /> Sample CSV
          </a>
        </div>
        <div className="panel-pad flex flex-col gap-4">
          <div className="max-w-2xl text-sm text-muted">
            <p>
              Use these columns:{" "}
              <code className="rounded bg-surface-muted px-1 py-0.5 text-[13px] break-words text-ink">
                customer_name, contact, order_date, order_time, gross_amount, ref, points_redeemed
              </code>
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>New customers are created; orders are recorded oldest first.</li>
              <li>Rows whose bill number is already recorded are skipped, so importing twice is safe.</li>
              <li>Dates are read in your business&apos;s time zone, and points use today&apos;s rules.</li>
            </ul>
          </div>
          {canImport ? (
            <ImportForm />
          ) : (
            <p className="notice notice-info">Only owners and admins can import. Ask one of them to run it.</p>
          )}
        </div>
      </section>
    </div>
  );
}
