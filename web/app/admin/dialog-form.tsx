"use client";

import { useActionState, useId, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import type { AdminResult } from "./actions";

// A button that opens a dialog with a form. The fields come from the caller; the
// result shows inside the dialog on error and under the button on success.
export function DialogForm({
  label,
  title,
  intro,
  submitLabel,
  action,
  children,
  buttonClass = "btn-quiet btn-sm",
  danger,
}: {
  label: string;
  title: string;
  intro?: React.ReactNode;
  submitLabel: string;
  action: (prev: AdminResult, form: FormData) => Promise<AdminResult>;
  children: React.ReactNode;
  buttonClass?: string;
  danger?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, run] = useActionState(async (prev: AdminResult, form: FormData) => {
    const r = await action(prev, form);
    if (r?.ok) setOpen(false);
    return r;
  }, null);
  const titleId = useId();
  return (
    <div className="flex flex-col gap-2">
      <div>
        <button type="button" className={buttonClass} onClick={() => setOpen(true)}>
          {label}
        </button>
      </div>
      {state?.ok && !open && <FormMessage tone="success">{state.ok}</FormMessage>}
      <Dialog open={open} onClose={() => setOpen(false)} title={title} labelledBy={titleId}>
        <form action={run} className="flex flex-col gap-3">
          {intro && <div className="text-sm text-muted">{intro}</div>}
          {children}
          {state?.error && <FormMessage tone="error">{state.error}</FormMessage>}
          <SubmitButton pendingLabel="Saving…" className={danger ? "btn-danger min-h-11" : "btn min-h-11"}>
            {submitLabel}
          </SubmitButton>
          <button type="button" className="btn-quiet min-h-11" onClick={() => setOpen(false)}>
            Cancel
          </button>
        </form>
      </Dialog>
    </div>
  );
}
