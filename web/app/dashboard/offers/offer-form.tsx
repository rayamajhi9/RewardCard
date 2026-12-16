"use client";

import { useActionState, useId, useState } from "react";
import { Plus } from "lucide-react";
import { createOffer } from "./actions";
import { Dialog } from "@/components/ui/dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { useToast } from "@/components/ui/toast";

export default function OfferDialog({ today, first }: { today: string; first?: boolean }) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        <Plus aria-hidden size={16} /> {first ? "Publish your first offer" : "New offer"}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="New offer" labelledBy={titleId}>
        {open && <OfferForm today={today} onDone={() => setOpen(false)} />}
      </Dialog>
    </>
  );
}

function OfferForm({ today, onDone }: { today: string; onDone: () => void }) {
  const toast = useToast();
  const [start, setStart] = useState(today);
  const [error, action, pending] = useActionState(async (prev: string | null, form: FormData) => {
    const r = await createOffer(prev, form);
    if (!r) {
      toast("Offer published. It's on every member's card and in their inbox.");
      onDone();
    }
    return r;
  }, null);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="label" htmlFor="offer-title">
          Title
        </label>
        <input
          id="offer-title"
          name="title"
          required
          maxLength={120}
          className="input"
          placeholder="Double points on Fridays"
          autoFocus
        />
      </div>
      <div>
        <label className="label" htmlFor="offer-start">
          Starts
        </label>
        <input
          id="offer-start"
          name="starts_on"
          type="date"
          required
          value={start}
          min={today}
          onChange={(e) => setStart(e.target.value)}
          className="input"
        />
      </div>
      <div>
        <label className="label" htmlFor="offer-end">
          Ends
        </label>
        <input id="offer-end" name="ends_on" type="date" required defaultValue={today} min={start} className="input" />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="offer-body">
          Details <span className="text-subtle">(optional)</span>
        </label>
        <textarea id="offer-body" name="body" rows={3} maxLength={1000} className="input" />
      </div>
      <label className="flex items-start gap-2.5 text-sm sm:col-span-2">
        <input type="checkbox" name="show_popup" className="check mt-0.5" />
        <span>
          Also show it as a pop-up
          <span className="block text-xs text-subtle">Once per phone, when the customer next opens their card.</span>
        </span>
      </label>
      {error && (
        <div className="sm:col-span-2">
          <FormMessage tone="error">{error}</FormMessage>
        </div>
      )}
      <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn-quiet" onClick={onDone}>
          Cancel
        </button>
        <SubmitButton pending={pending} pendingLabel="Publishing…">
          Publish offer
        </SubmitButton>
      </div>
    </form>
  );
}
