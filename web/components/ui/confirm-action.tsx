"use client";

import { useId, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { Dialog } from "./dialog";
import { useToast } from "./toast";

// A button that runs a server action, optionally after a confirmation dialog,
// and reports the outcome as a toast instead of breaking the page on error.
export function ActionButton({
  action,
  fields,
  label,
  pendingLabel,
  success,
  confirm,
  className = "btn-quiet btn-sm",
  icon,
}: {
  action: (form: FormData) => Promise<unknown>;
  fields: Record<string, string>;
  label: string;
  pendingLabel?: string;
  success: string;
  confirm?: { title: string; body: React.ReactNode; confirmLabel: string; danger?: boolean };
  className?: string;
  icon?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const toast = useToast();
  const titleId = useId();

  function run() {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    start(async () => {
      try {
        const r = await action(fd);
        setOpen(false);
        // an action may return { error } instead of throwing, so the message survives production builds
        const err = r && typeof r === "object" && "error" in r ? (r as { error?: unknown }).error : null;
        if (typeof err === "string" && err) toast(err, "error");
        else toast(success);
      } catch (e) {
        setOpen(false);
        const msg = e instanceof Error && e.message && !e.message.includes("Server Components") ? e.message : null;
        toast(msg ?? "That didn't go through. Refresh the page and try again.", "error");
      }
    });
  }

  return (
    <>
      <button type="button" className={className} disabled={pending} onClick={() => (confirm ? setOpen(true) : run())}>
        {pending ? <Loader2 aria-hidden size={14} className="animate-spin motion-reduce:animate-none" /> : icon}
        {pending ? (pendingLabel ?? label) : label}
      </button>
      {confirm && (
        <Dialog open={open} onClose={() => !pending && setOpen(false)} title={confirm.title} labelledBy={titleId}>
          <div className="text-sm text-muted">{confirm.body}</div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn-quiet" onClick={() => setOpen(false)} disabled={pending}>
              Keep it
            </button>
            <button type="button" className={confirm.danger ? "btn-danger" : "btn"} onClick={run} disabled={pending} autoFocus>
              {pending && <Loader2 aria-hidden size={16} className="animate-spin motion-reduce:animate-none" />}
              {confirm.confirmLabel}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
