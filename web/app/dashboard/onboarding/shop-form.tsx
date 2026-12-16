"use client";

import { useActionState, useState } from "react";
import { createMerchant } from "./actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";

const toSlug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

export default function ShopForm({ countries, zones }: { countries: { code: string; name: string }[]; zones: string[] }) {
  const [error, action, pending] = useActionState(createMerchant, null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [touched, setTouched] = useState(false);
  const shown = touched ? slug : toSlug(name);
  return (
    <form action={action} className="flex flex-col gap-4">
      <div>
        <label className="label" htmlFor="name">
          Business name
        </label>
        <input
          id="name"
          name="name"
          required
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
      </div>
      <div>
        <label className="label" htmlFor="slug">
          Link for customers
        </label>
        <div className="flex items-stretch">
          <span className="flex items-center rounded-l-[var(--radius-control)] border border-r-0 border-line-input bg-surface-muted px-3 text-sm text-subtle">
            /m/
          </span>
          <input
            id="slug"
            name="slug"
            required
            pattern="[a-z0-9\-]{3,40}"
            className="input rounded-l-none"
            placeholder="my-cafe"
            value={shown}
            onChange={(e) => {
              setTouched(true);
              setSlug(e.target.value.toLowerCase());
            }}
            aria-describedby="slug-hint"
          />
        </div>
        <p id="slug-hint" className="hint">
          3 to 40 lowercase letters, numbers or dashes. Customers open this to join.
        </p>
      </div>
      <div>
        <label className="label" htmlFor="currency">
          Currency
        </label>
        <select id="currency" name="currency" className="input" defaultValue="NPR">
          <option value="NPR">NPR, Nepalese rupee</option>
          <option value="USD">USD, US dollar</option>
          <option value="INR">INR, Indian rupee</option>
          <option value="EUR">EUR, euro</option>
          <option value="GBP">GBP, British pound</option>
          <option value="AUD">AUD, Australian dollar</option>
        </select>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="country">
            Country
          </label>
          <select id="country" name="country" className="input" defaultValue="NP">
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="timezone">
            Time zone
          </label>
          <select id="timezone" name="timezone" className="input" defaultValue="Asia/Kathmandu">
            {zones.map((z) => (
              <option key={z} value={z}>
                {z.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="hint -mt-2">The currency can&apos;t be changed once the shop is created.</p>
      {error && <FormMessage tone="error">{error}</FormMessage>}
      <SubmitButton pending={pending} pendingLabel="Creating…">
        Create shop
      </SubmitButton>
    </form>
  );
}
