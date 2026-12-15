"use client";

import { useActionState, useState } from "react";
import { saveRule } from "./actions";

type Values = { min: string; points: string; redeem_rate: string };

export default function RuleForm({
  kind,
  money,
  replaces,
  initial,
  label,
}: {
  kind: string;
  money: boolean;
  replaces?: string;
  initial?: Values;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [error, action, pending] = useActionState(async (prev: string | null, form: FormData) => {
    const r = await saveRule(prev, form);
    if (!r) setOpen(false);
    return r;
  }, null);
  if (!open)
    return (
      <button className="btn-quiet" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  return (
    <form action={action} className="flex flex-wrap items-end gap-2 rounded-lg bg-stone-50 p-3">
      <input type="hidden" name="kind" value={kind} />
      {replaces && <input type="hidden" name="replaces" value={replaces} />}
      <div>
        <label className="label">{money ? "Min amount" : "Min visits"}</label>
        <input name="min" required defaultValue={initial?.min} inputMode="decimal" className="input w-28" />
      </div>
      <div>
        <label className="label">Points</label>
        <input name="points" required defaultValue={initial?.points} inputMode="numeric" className="input w-24" />
      </div>
      <div>
        <label className="label">Pts per 1 unit</label>
        <input name="redeem_rate" required defaultValue={initial?.redeem_rate} inputMode="numeric" className="input w-24" />
      </div>
      <button className="btn" disabled={pending}>
        Save
      </button>
      <button type="button" className="btn-quiet" onClick={() => setOpen(false)}>
        Cancel
      </button>
      {error && <p className="w-full text-sm text-red-700">{error}</p>}
    </form>
  );
}
