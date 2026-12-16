"use client";

import { useActionState, useId, useState, useTransition } from "react";
import { Pencil, Plus } from "lucide-react";
import { saveRule, saveWelcome } from "./actions";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { useToast } from "@/components/ui/toast";

type Values = { min: string; points: string; redeem_rate: string };

// Add or edit one row of a rule ladder, in a dialog.
export default function RuleDialog({
  kind,
  title,
  money,
  currency,
  replaces,
  initial,
}: {
  kind: string;
  title: string;
  money: boolean;
  currency: string;
  replaces?: string;
  initial?: Values;
}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  return (
    <>
      {replaces ? (
        <button type="button" className="btn-quiet btn-sm" onClick={() => setOpen(true)}>
          <Pencil aria-hidden size={14} /> Edit
        </button>
      ) : (
        <button type="button" className="btn-quiet btn-sm" onClick={() => setOpen(true)}>
          <Plus aria-hidden size={14} /> Add a row
        </button>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={replaces ? `Edit row · ${title}` : `Add a row · ${title}`}
        labelledBy={titleId}
      >
        {open && (
          <RuleForm
            kind={kind}
            money={money}
            currency={currency}
            replaces={replaces}
            initial={initial}
            onDone={() => setOpen(false)}
          />
        )}
      </Dialog>
    </>
  );
}

function RuleForm({
  kind,
  money,
  currency,
  replaces,
  initial,
  onDone,
}: {
  kind: string;
  money: boolean;
  currency: string;
  replaces?: string;
  initial?: Values;
  onDone: () => void;
}) {
  const toast = useToast();
  const [error, action, pending] = useActionState(async (prev: string | null, form: FormData) => {
    const r = await saveRule(prev, form);
    if (!r) {
      toast(replaces ? "Row saved. It applies to new orders from now." : "Row added. It applies to new orders from now.");
      onDone();
    }
    return r;
  }, null);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-3">
      <input type="hidden" name="kind" value={kind} />
      {replaces && <input type="hidden" name="replaces" value={replaces} />}
      <div>
        <label className="label" htmlFor="rule-min">
          {money ? `From (${currency})` : "From visit no."}
        </label>
        <input id="rule-min" name="min" required defaultValue={initial?.min} inputMode="decimal" className="input" autoFocus />
      </div>
      <div>
        <label className="label" htmlFor="rule-points">
          Points per order
        </label>
        <input id="rule-points" name="points" required defaultValue={initial?.points} inputMode="numeric" className="input" />
      </div>
      <div>
        <label className="label" htmlFor="rule-rate">
          Points per 1 {currency}
        </label>
        <input
          id="rule-rate"
          name="redeem_rate"
          required
          defaultValue={initial?.redeem_rate}
          inputMode="numeric"
          className="input"
        />
      </div>
      <p className="hint -mt-1 sm:col-span-3">
        Points per order are added once the customer reaches this row. The redeem rate is how many points make 1 {currency} off;
        lower is better for the customer.
      </p>
      {error && (
        <div className="sm:col-span-3">
          <FormMessage tone="error">{error}</FormMessage>
        </div>
      )}
      <div className="flex flex-col-reverse gap-2 sm:col-span-3 sm:flex-row sm:justify-end">
        <button type="button" className="btn-quiet" onClick={onDone}>
          Cancel
        </button>
        <SubmitButton pending={pending} pendingLabel="Saving…">
          {replaces ? "Save row" : "Add row"}
        </SubmitButton>
      </div>
    </form>
  );
}

export function WelcomeForm({ current, points }: { current: string; points: number }) {
  const [value, setValue] = useState(String(points));
  const [pending, start] = useTransition();
  const toast = useToast();
  const changed = (Number(value) || 0) !== points;
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          try {
            await saveWelcome(fd);
            const n = Number(value) || 0;
            toast(n > 0 ? `New members now get ${n} points when they join.` : "Welcome bonus turned off.");
          } catch {
            toast("The welcome bonus didn't save. Try again.", "error");
          }
        });
      }}
    >
      <input type="hidden" name="current" value={current} />
      <div>
        <label className="label" htmlFor="welcome-points">
          Points on joining
        </label>
        <input
          id="welcome-points"
          name="points"
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/[^0-9]/g, ""))}
          inputMode="numeric"
          className="input w-32 tabular-nums"
        />
      </div>
      <SubmitButton pending={pending} pendingLabel="Saving…" className="btn-quiet">
        Save
      </SubmitButton>
      {!changed && <p className="w-full text-xs text-subtle">{points > 0 ? "On." : "Off. Enter a number to turn it on."}</p>}
    </form>
  );
}
