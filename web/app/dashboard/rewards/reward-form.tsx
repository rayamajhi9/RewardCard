"use client";

import { useActionState, useState } from "react";
import { saveReward } from "./actions";
import type { Reward } from "@/lib/rewards";

export default function RewardForm({ reward, currency }: { reward?: Reward; currency: string }) {
  const [open, setOpen] = useState(!reward);
  const [kind, setKind] = useState(reward?.kind ?? "item");
  const [error, action, pending] = useActionState(async (prev: string | null, form: FormData) => {
    const r = await saveReward(prev, form);
    if (!r && reward) setOpen(false);
    return r;
  }, null);
  if (!open)
    return (
      <button className="btn-quiet" onClick={() => setOpen(true)}>
        Edit
      </button>
    );
  const valueDefault =
    reward?.kind === "percent_off" ? (reward.value ? String(reward.value) : "") : reward?.value ? String(reward.value / 100) : "";
  return (
    <form action={action} className="grid gap-3 md:grid-cols-6">
      {reward && <input type="hidden" name="id" value={reward.id} />}
      <div className="md:col-span-2">
        <label className="label" htmlFor={`name-${reward?.id ?? "new"}`}>
          Name
        </label>
        <input id={`name-${reward?.id ?? "new"}`} name="name" required defaultValue={reward?.name} className="input" />
      </div>
      <div>
        <label className="label" htmlFor={`kind-${reward?.id ?? "new"}`}>
          Type
        </label>
        <select
          id={`kind-${reward?.id ?? "new"}`}
          name="kind"
          className="input"
          value={kind}
          onChange={(e) => setKind(e.target.value as Reward["kind"])}
        >
          <option value="item">Free item</option>
          <option value="percent_off">% off the bill</option>
          <option value="amount_off">Amount off the bill</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`value-${reward?.id ?? "new"}`}>
          {kind === "percent_off" ? "Percent" : kind === "amount_off" ? `Amount (${currency})` : `Item price (${currency})`}
        </label>
        <input
          id={`value-${reward?.id ?? "new"}`}
          name="value"
          key={kind}
          defaultValue={kind === reward?.kind ? valueDefault : ""}
          placeholder={kind === "item" ? "Optional" : undefined}
          inputMode="decimal"
          className="input"
        />
      </div>
      <div>
        <label className="label" htmlFor={`pts-${reward?.id ?? "new"}`}>
          Points needed
        </label>
        <input
          id={`pts-${reward?.id ?? "new"}`}
          name="points_cost"
          required
          inputMode="numeric"
          defaultValue={reward?.points_cost}
          className="input"
        />
      </div>
      <div>
        <label className="label" htmlFor={`stock-${reward?.id ?? "new"}`}>
          Stock
        </label>
        <input
          id={`stock-${reward?.id ?? "new"}`}
          name="stock"
          inputMode="numeric"
          placeholder="Unlimited"
          defaultValue={reward?.stock ?? ""}
          className="input"
        />
      </div>
      <div>
        <label className="label" htmlFor={`minbill-${reward?.id ?? "new"}`}>
          Min. bill ({currency})
        </label>
        <input
          id={`minbill-${reward?.id ?? "new"}`}
          name="min_bill"
          inputMode="decimal"
          placeholder="None"
          defaultValue={reward?.min_bill_minor ? String(reward.min_bill_minor / 100) : ""}
          className="input"
        />
      </div>
      <div className="md:col-span-4">
        <label className="label" htmlFor={`desc-${reward?.id ?? "new"}`}>
          Description for customers
        </label>
        <input id={`desc-${reward?.id ?? "new"}`} name="description" defaultValue={reward?.description ?? ""} className="input" />
      </div>
      <div className="flex items-end gap-2">
        <button className="btn" disabled={pending}>
          {reward ? "Save" : "Add reward"}
        </button>
        {reward && (
          <button type="button" className="btn-quiet" onClick={() => setOpen(false)}>
            Cancel
          </button>
        )}
      </div>
      {error && <p className="text-sm text-red-700 md:col-span-6">{error}</p>}
    </form>
  );
}
