// The audit rows, as a plain list. Used on the audit page and a shop's page.
export type AuditRow = {
  at: string;
  actor_email: string | null;
  action: string;
  merchant_name?: string | null;
  merchant_id?: string | null;
  target_email?: string | null;
  reason: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
};

const ACTIONS: Record<string, string> = {
  "merchant.status": "Shop status",
  "admin.grant": "Admin added",
  "admin.revoke": "Admin removed",
};

function change(r: AuditRow) {
  const key = r.action === "merchant.status" ? "status" : "role";
  const from = r.before?.[key];
  const to = r.after?.[key];
  if (from && to) return `${from} → ${to}`;
  if (to) return String(to);
  if (from) return `was ${from}`;
  return "";
}

export function AuditList({ rows, showShop }: { rows: AuditRow[]; showShop?: boolean }) {
  const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
  if (rows.length === 0) return <p className="px-4 py-8 text-center text-sm text-muted">Nothing recorded yet.</p>;
  return (
    <ul className="divide-y divide-line">
      {rows.map((r, i) => (
        <li key={`${r.at}-${i}`} className="flex flex-col gap-0.5 px-4 py-3 text-sm">
          <p>
            <span className="font-medium">{ACTIONS[r.action] ?? r.action}</span>
            {showShop && r.merchant_name ? ` · ${r.merchant_name}` : ""}
            {r.target_email ? ` · ${r.target_email}` : ""} <span className="text-muted">{change(r)}</span>
          </p>
          {r.reason && <p className="text-muted">“{r.reason}”</p>}
          <p className="text-xs text-subtle">
            {when.format(new Date(r.at))} UTC · {r.actor_email ?? "unknown"}
          </p>
        </li>
      ))}
    </ul>
  );
}
