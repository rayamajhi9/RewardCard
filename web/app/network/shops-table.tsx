"use client";

import { DialogForm } from "@/app/admin/dialog-form";
import { decideShop } from "./actions";

export type NetworkShop = {
  id: string; shop: string; slug: string; status: string; reason: string | null;
  applied_at: string; decided_at: string | null; city?: string | null; problem?: string | null;
  previous?: { status: string; reason: string | null; at: string } | null;
};

const BADGE: Record<string, string> = {
  applied: "badge badge-warning", approved: "badge badge-success", suspended: "badge badge-danger",
  rejected: "badge badge-neutral", left: "badge badge-neutral",
};

const ACTIONS: Record<string, { decision: string; label: string; title: string; body: string; reason: boolean; danger?: boolean }[]> = {
  applied: [
    { decision: "approve", label: "Approve", title: "Approve this shop?", body: "The shop joins the network. Its tills will earn and spend network points once those are switched on.", reason: false },
    { decision: "reject", label: "Turn down", title: "Turn down this application?", body: "The shop sees your reason and can apply again later.", reason: true, danger: true },
  ],
  approved: [
    { decision: "suspend", label: "Suspend", title: "Suspend this shop?", body: "Its tills stop earning and spending network points at once. The shop sees your reason.", reason: true, danger: true },
  ],
  suspended: [
    { decision: "reinstate", label: "Reinstate", title: "Reinstate this shop?", body: "Its tills can earn and spend network points again.", reason: false },
  ],
};

// Shops in a network, with the decisions a network admin can take on each.
export function ShopsTable({ shops, canDecide }: { shops: NetworkShop[]; canDecide: boolean }) {
  const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });
  return (
    <div className="overflow-x-auto">
      <table className="table table-stack">
        <thead><tr><th>Shop</th><th>Status</th><th>Applied</th><th>Note</th>{canDecide && <th><span className="sr-only">Actions</span></th>}</tr></thead>
        <tbody>
          {shops.map((s) => (
            <tr key={s.id}>
              <td data-label="Shop"><span className="font-medium">{s.shop}</span>
                <span className="block text-xs text-subtle">/m/{s.slug}{s.city ? ` · ${s.city}` : ""}</span></td>
              <td data-label="Status"><span className={BADGE[s.status] ?? "badge badge-neutral"}>{s.status}</span></td>
              <td data-label="Applied">{date.format(new Date(s.applied_at))}</td>
              <td data-label="Note" className="text-sm text-muted">
                {s.problem && <span className="block text-danger">{s.problem}</span>}
                {s.previous && (
                  <span className="block text-warning">
                    Earlier {s.previous.status} on {date.format(new Date(s.previous.at))}{s.previous.reason ? `: ${s.previous.reason}` : ""}
                  </span>
                )}
                {s.reason}
              </td>
              {canDecide && (
                <td data-label="Actions">
                  <div className="flex flex-wrap gap-2">
                    {(ACTIONS[s.status] ?? []).map((a) => (
                      <DialogForm key={a.decision} label={a.label} title={a.title} intro={a.body} submitLabel={a.label}
                        action={decideShop} danger={a.danger}>
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="decision" value={a.decision} />
                        {a.reason && (
                          <div>
                            <label className="label" htmlFor={`r-${s.id}-${a.decision}`}>Reason (the shop sees it)</label>
                            <textarea id={`r-${s.id}-${a.decision}`} name="reason" required maxLength={500} rows={3} className="input" />
                          </div>
                        )}
                      </DialogForm>
                    ))}
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
