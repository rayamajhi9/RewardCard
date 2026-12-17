"use client";

import { DialogForm } from "../dialog-form";
import { createNetwork } from "./actions";

export function CreateNetwork({ currencies }: { currencies: string[] }) {
  return (
    <DialogForm label="New network" buttonClass="btn" title="Create a network" submitLabel="Create network" action={createNetwork}
      intro="A network starts as a draft, in pilot mode: no money moves between shops until settlement is built.">
      <div>
        <label className="label" htmlFor="n-name">Name</label>
        <input id="n-name" name="name" required maxLength={80} className="input" />
      </div>
      <div>
        <label className="label" htmlFor="n-slug">Link name</label>
        <input id="n-slug" name="slug" required maxLength={40} pattern="[a-z0-9-]{3,40}" className="input" placeholder="pokhara-food" />
        <p className="mt-1 text-xs text-subtle">Lowercase letters, numbers and dashes. The network page is /network/&lt;link name&gt;.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="n-cur">Currency</label>
          <select id="n-cur" name="currency" defaultValue="NPR" className="input">
            {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="n-val">100 points are worth</label>
          <input id="n-val" name="value" required inputMode="decimal" className="input" placeholder="10.00" />
        </div>
      </div>
      <p className="text-xs text-subtle">The currency and point value are fixed once the network has points.</p>
      <div>
        <label className="label" htmlFor="n-email">First network owner (email, optional)</label>
        <input id="n-email" name="email" type="email" maxLength={200} className="input" />
      </div>
    </DialogForm>
  );
}
