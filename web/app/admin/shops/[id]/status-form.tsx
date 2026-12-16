"use client";

import { useActionState, useId, useState } from "react";
import { setShopStatus, type AdminResult } from "../../actions";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";

const COPY: Record<string, { label: string; title: string; body: string; danger?: boolean }> = {
  suspended: {
    label: "Suspend shop",
    title: "Suspend this shop?",
    body: "Sales, new members, reward claims and voucher use stop at once. Staff see your reason on their dashboard; customers see only that the programme is paused.",
    danger: true,
  },
  active: {
    label: "Reactivate shop",
    title: "Reactivate this shop?",
    body: "Sales and new members start working again. Staff no longer see the suspension notice.",
  },
  draft: {
    label: "Set back to draft",
    title: "Set this shop back to draft?",
    body: "Customers can't join until an owner or admin opens the shop again from Settings.",
  },
};

// Changing a shop's status always asks for a reason; it lands in the audit log.
export function StatusForm({ id, current }: { id: string; current: string }) {
  const [target, setTarget] = useState<string | null>(null);
  const [state, action] = useActionState(async (prev: AdminResult, form: FormData) => {
    const r = await setShopStatus(prev, form);
    if (r?.ok) setTarget(null); // close the dialog; errors stay inside it
    return r;
  }, null);
  const titleId = useId();
  const options = current === "suspended" ? ["active"] : current === "active" ? ["suspended", "draft"] : ["active", "suspended"];
  const copy = target ? COPY[target] : null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {options.map((s) => (
          <button
            key={s}
            type="button"
            className={COPY[s].danger ? "btn-danger btn-sm" : "btn-quiet btn-sm"}
            onClick={() => setTarget(s)}
          >
            {COPY[s].label}
          </button>
        ))}
      </div>
      {state?.ok && !target && <FormMessage tone="success">{state.ok}</FormMessage>}
      <Dialog open={Boolean(target)} onClose={() => setTarget(null)} title={copy?.title ?? ""} labelledBy={titleId}>
        {copy && target && (
          <form action={action} className="flex flex-col gap-3">
            <p className="text-sm text-muted">{copy.body}</p>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="status" value={target} />
            <div>
              <label className="label" htmlFor="a-reason">
                Reason
              </label>
              <textarea id="a-reason" name="reason" required maxLength={500} rows={3} className="input" />
              <p className="mt-1 text-xs text-subtle">Kept in the audit log.{target === "suspended" ? " Shown to the shop's staff." : ""}</p>
            </div>
            {state?.error && <FormMessage tone="error">{state.error}</FormMessage>}
            <SubmitButton pendingLabel="Saving…" className={copy.danger ? "btn-danger min-h-11" : "btn min-h-11"}>
              {copy.label}
            </SubmitButton>
            <button type="button" className="btn-quiet min-h-11" onClick={() => setTarget(null)}>
              Cancel
            </button>
          </form>
        )}
      </Dialog>
    </div>
  );
}
