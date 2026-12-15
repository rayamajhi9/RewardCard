"use client";

import { useActionState, useRef } from "react";
import { createOffer } from "./actions";

export default function OfferForm({ today }: { today: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [error, action, pending] = useActionState(async (prev: string | null, form: FormData) => {
    const r = await createOffer(prev, form);
    if (!r) formRef.current?.reset();
    return r;
  }, null);
  return (
    <form ref={formRef} action={action} className="grid gap-3 md:grid-cols-4">
      <div className="md:col-span-2">
        <label className="label" htmlFor="offer-title">
          Title
        </label>
        <input id="offer-title" name="title" required maxLength={120} className="input" placeholder="Double points on Fridays" />
      </div>
      <div>
        <label className="label" htmlFor="offer-start">
          Starts
        </label>
        <input id="offer-start" name="starts_on" type="date" required defaultValue={today} className="input" />
      </div>
      <div>
        <label className="label" htmlFor="offer-end">
          Ends
        </label>
        <input id="offer-end" name="ends_on" type="date" required defaultValue={today} className="input" />
      </div>
      <div className="md:col-span-4">
        <label className="label" htmlFor="offer-body">
          Details
        </label>
        <textarea id="offer-body" name="body" rows={3} maxLength={1000} className="input" />
      </div>
      <label className="flex items-center gap-2 text-sm md:col-span-3">
        <input type="checkbox" name="show_popup" /> Also show it as a pop-up when customers open their card
      </label>
      <div className="md:text-right">
        <button className="btn" disabled={pending}>
          {pending ? "Saving…" : "Publish offer"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700 md:col-span-4">
          {error}
        </p>
      )}
    </form>
  );
}
