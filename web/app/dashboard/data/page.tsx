import ImportForm from "./import-form";

const SAMPLE = "/dashboard/data/export/sample";

export default function DataPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Import & export</h1>
      <section className="card">
        <h2 className="font-semibold">Export</h2>
        <p className="text-sm text-stone-500">Spreadsheets for Excel, Google Sheets or your accountant.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download from a route handler */}
          <a className="btn-quiet" href="/dashboard/data/export/orders">
            Orders CSV
          </a>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download from a route handler */}
          <a className="btn-quiet" href="/dashboard/data/export/customers">
            Customers CSV
          </a>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download from a route handler */}
          <a className="btn-quiet" href="/dashboard/data/export/all">
            Everything (JSON)
          </a>
        </div>
      </section>
      <section className="card">
        <h2 className="font-semibold">Bulk import orders</h2>
        <p className="text-sm text-stone-500">
          Same columns as the LoyaltyPulse prototype:{" "}
          <code>customer_name, contact, order_date, order_time, gross_amount, ref, points_redeemed</code>. New
          customers are created, orders are recorded oldest first, and rows whose ref is already recorded are
          skipped. Dates and times are read in your business&apos;s time zone. Points are worked out with today&apos;s
          rules.
        </p>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download from a route handler */}
        <a className="mt-2 inline-block text-sm text-emerald-700 underline" href={SAMPLE}>
          Download sample CSV
        </a>
        <div className="mt-4">
          <ImportForm />
        </div>
      </section>
    </div>
  );
}
