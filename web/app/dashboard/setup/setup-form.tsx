"use client";

import { useActionState } from "react";
import { createMerchant } from "./actions";

export default function SetupForm() {
  const [error, action, pending] = useActionState(createMerchant, null);
  return (
    <form action={action} className="card mt-6 flex flex-col gap-4">
      <div>
        <label className="label" htmlFor="name">
          Business name
        </label>
        <input id="name" name="name" required className="input" />
      </div>
      <div>
        <label className="label" htmlFor="slug">
          Link name for customers
        </label>
        <input id="slug" name="slug" required pattern="[a-z0-9\-]{3,40}" className="input" placeholder="my-cafe" />
        <p className="mt-1 text-xs text-stone-500">Customers will open /m/your-link-name.</p>
      </div>
      <div>
        <label className="label" htmlFor="currency">
          Currency
        </label>
        <select id="currency" name="currency" className="input" defaultValue="NPR">
          <option>NPR</option>
          <option>USD</option>
          <option>INR</option>
          <option>EUR</option>
          <option>GBP</option>
          <option>AUD</option>
        </select>
      </div>
      <button className="btn" disabled={pending}>
        {pending ? "Creating…" : "Create program"}
      </button>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
