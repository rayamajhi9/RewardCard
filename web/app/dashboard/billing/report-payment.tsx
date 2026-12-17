"use client";

import { DialogForm } from "@/app/admin/dialog-form";
import { METHOD_NAMES, type PaymentNotice } from "@/lib/billing";
import { reportPayment } from "./actions";

// "I've paid": the owner tells RewardCard how and when they paid, so someone can
// find the payment and switch the plan on. Sending it again updates it.
export function ReportPayment({ reference, today, notice }: { reference: string; today: string; notice: PaymentNotice | null }) {
  const again = notice && !notice.dismissed_at;
  return (
    <DialogForm
      label={again ? "Change what you told us" : "I've paid, add transaction ID"}
      buttonClass={again ? "btn-quiet btn-sm" : "btn w-full sm:w-auto"}
      title={`Tell us you paid ${reference}`}
      intro="We'll check our bank or wallet and switch your plan on, usually within one working day."
      submitLabel="Send to RewardCard"
      action={reportPayment}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="rp-method">How you paid</label>
          <select id="rp-method" name="method" className="input" defaultValue={notice?.method ?? "esewa"}>
            {Object.entries(METHOD_NAMES).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="rp-date">Date paid</label>
          <input id="rp-date" name="paid_on" type="date" required max={today} defaultValue={notice?.paid_on ?? today} className="input" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="rp-ref">Transaction ID or reference</label>
        <input id="rp-ref" name="reference" required maxLength={120} defaultValue={notice?.reference ?? ""} className="input" autoComplete="off" />
      </div>
      <div>
        <label className="label" htmlFor="rp-note">Note <span className="text-subtle">(optional)</span></label>
        <textarea id="rp-note" name="note" maxLength={500} rows={2} defaultValue={notice?.note ?? ""} className="input" />
      </div>
    </DialogForm>
  );
}
