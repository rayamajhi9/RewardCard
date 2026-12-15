"use client";

import { useActionState } from "react";
import { claimVoucherCode } from "./actions";

export default function CodeForm() {
  const [message, action, pending] = useActionState(claimVoucherCode, null);
  const ok = message?.startsWith("Voucher ");
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <div>
        <label className="label" htmlFor="voucher-code">
          Voucher code
        </label>
        <input
          id="voucher-code"
          name="code"
          required
          autoComplete="off"
          placeholder="e.g. 3FA9C21B"
          className="input font-mono uppercase"
        />
      </div>
      <button className="btn" disabled={pending}>
        {pending ? "Checking…" : "Use voucher"}
      </button>
      {message && (
        <p role="status" className={`w-full text-sm ${ok ? "text-emerald-700" : "text-red-700"}`}>
          {message}
        </p>
      )}
    </form>
  );
}
