"use client";

import { useActionState, useId, useState } from "react";
import { minorToInput } from "@/lib/money";
import { Pencil, Plus } from "lucide-react";
import { saveReward } from "./actions";
import type { Reward } from "@/lib/rewards";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { useToast } from "@/components/ui/toast";

// "Add reward" and "Edit" both open this form in a dialog.
export default function RewardDialog({
  reward,
  currency,
  variant = "edit",
}: {
  reward?: Reward;
  currency: string;
  variant?: "add" | "edit" | "empty";
}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  return (
    <>
      {variant === "edit" ? (
        <button type="button" className="btn-quiet btn-sm" onClick={() => setOpen(true)}>
          <Pencil aria-hidden size={14} /> Edit
        </button>
      ) : (
        <button type="button" className="btn" onClick={() => setOpen(true)}>
          <Plus aria-hidden size={16} /> {variant === "empty" ? "Add your first reward" : "Add reward"}
        </button>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={reward ? `Edit ${reward.name}` : "Add a reward"}
        labelledBy={titleId}
      >
        {open && <RewardForm reward={reward} currency={currency} onDone={() => setOpen(false)} />}
      </Dialog>
    </>
  );
}

function RewardForm({ reward, currency, onDone }: { reward?: Reward; currency: string; onDone: () => void }) {
  const [kind, setKind] = useState(reward?.kind ?? "item");
  const toast = useToast();
  const [error, action, pending] = useActionState(async (prev: string | null, form: FormData) => {
    const r = await saveReward(prev, form);
    if (!r) {
      toast(reward ? `Saved ${String(form.get("name"))}.` : `Added ${String(form.get("name"))}. Customers can claim it now.`);
      onDone();
    }
    return r;
  }, null);
  const id = (f: string) => `${f}-${reward?.id ?? "new"}`;
  const valueDefault =
    reward?.kind === "percent_off" ? (reward.value ? String(reward.value) : "") : minorToInput(reward?.value, currency);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      {reward && <input type="hidden" name="id" value={reward.id} />}
      <div className="sm:col-span-2">
        <label className="label" htmlFor={id("name")}>
          Name
        </label>
        <input
          id={id("name")}
          name="name"
          required
          defaultValue={reward?.name}
          className="input"
          placeholder="Free coffee"
          autoFocus
        />
      </div>
      <div>
        <label className="label" htmlFor={id("kind")}>
          What they get
        </label>
        <select
          id={id("kind")}
          name="kind"
          className="input"
          value={kind}
          onChange={(e) => setKind(e.target.value as Reward["kind"])}
        >
          <option value="item">A free item</option>
          <option value="percent_off">% off the bill</option>
          <option value="amount_off">An amount off the bill</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor={id("value")}>
          {kind === "percent_off"
            ? "Percent off"
            : kind === "amount_off"
              ? `Amount off (${currency})`
              : `Item price (${currency})`}
        </label>
        <input
          id={id("value")}
          name="value"
          key={kind}
          required={kind !== "item"}
          defaultValue={kind === reward?.kind ? valueDefault : ""}
          placeholder={kind === "item" ? "Optional" : undefined}
          inputMode="decimal"
          className="input"
        />
        {kind === "item" && <p className="hint">With a price, the till takes it off the bill.</p>}
      </div>
      <div>
        <label className="label" htmlFor={id("pts")}>
          Points needed
        </label>
        <input
          id={id("pts")}
          name="points_cost"
          required
          inputMode="numeric"
          defaultValue={reward?.points_cost}
          className="input"
        />
      </div>
      <div>
        <label className="label" htmlFor={id("stock")}>
          Stock
        </label>
        <input
          id={id("stock")}
          name="stock"
          inputMode="numeric"
          placeholder="Unlimited"
          defaultValue={reward?.stock ?? ""}
          className="input"
        />
      </div>
      <div>
        <label className="label" htmlFor={id("minbill")}>
          Minimum bill ({currency})
        </label>
        <input
          id={id("minbill")}
          name="min_bill"
          inputMode="decimal"
          placeholder="None"
          defaultValue={minorToInput(reward?.min_bill_minor, currency)}
          className="input"
        />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor={id("desc")}>
          Description for customers <span className="text-subtle">(optional)</span>
        </label>
        <textarea id={id("desc")} name="description" rows={2} defaultValue={reward?.description ?? ""} className="input" />
      </div>
      {error && (
        <div className="sm:col-span-2">
          <FormMessage tone="error">{error}</FormMessage>
        </div>
      )}
      <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn-quiet" onClick={onDone}>
          Cancel
        </button>
        <SubmitButton pending={pending} pendingLabel="Saving…">
          {reward ? "Save changes" : "Add reward"}
        </SubmitButton>
      </div>
    </form>
  );
}
