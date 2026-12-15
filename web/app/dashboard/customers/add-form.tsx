"use client";

import { useActionState } from "react";
import { addCustomer } from "./actions";

export default function AddCustomerForm() {
  const [message, action, pending] = useActionState(addCustomer, null);
  return (
    <form action={action} className="card flex flex-wrap items-end gap-3">
      <div className="min-w-48 flex-1">
        <label className="label" htmlFor="name">
          Full name
        </label>
        <input id="name" name="name" className="input" />
      </div>
      <div className="min-w-48 flex-1">
        <label className="label" htmlFor="contact">
          Email or phone
        </label>
        <input id="contact" name="contact" required className="input" />
      </div>
      <button className="btn" disabled={pending}>
        + Add customer
      </button>
      {message && <p className="w-full text-sm text-stone-600">{message}</p>}
    </form>
  );
}
