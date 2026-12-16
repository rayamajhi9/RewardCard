"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { saveOutlet } from "./actions";

export type Outlet = {
  id: string;
  name: string;
  status: "active" | "paused" | "closed";
  phone: string | null;
  email: string | null;
  timezone: string | null;
  address: { line1?: string; line2?: string; city?: string; region?: string; postcode?: string };
};

export function OutletForm({ outlet, zones, shopZone }: { outlet?: Outlet; zones: string[]; shopZone: string }) {
  const [state, action] = useActionState(saveOutlet, null);
  const k = outlet?.id ?? "new";
  const a = outlet?.address ?? {};
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      {outlet && <input type="hidden" name="id" value={outlet.id} />}
      <div>
        <label className="label" htmlFor={`o-name-${k}`}>Name</label>
        <input id={`o-name-${k}`} name="name" required maxLength={80} defaultValue={outlet?.name ?? ""} className="input" placeholder="Lakeside" />
      </div>
      <div>
        <label className="label" htmlFor={`o-status-${k}`}>Status</label>
        <select id={`o-status-${k}`} name="status" defaultValue={outlet?.status ?? "active"} className="input">
          <option value="active">Open: takes sales</option>
          <option value="paused">Paused: no sales for now</option>
          <option value="closed">Closed for good</option>
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`o-l1-${k}`}>Address</label>
        <input id={`o-l1-${k}`} name="line1" maxLength={120} defaultValue={a.line1 ?? ""} className="input" placeholder="Street and number" />
      </div>
      <div className="sm:col-span-2">
        <label className="sr-only" htmlFor={`o-l2-${k}`}>Address line 2</label>
        <input id={`o-l2-${k}`} name="line2" maxLength={120} defaultValue={a.line2 ?? ""} className="input" placeholder="Area, building (optional)" />
      </div>
      <div>
        <label className="label" htmlFor={`o-city-${k}`}>City</label>
        <input id={`o-city-${k}`} name="city" maxLength={80} defaultValue={a.city ?? ""} className="input" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor={`o-region-${k}`}>Province / state</label>
          <input id={`o-region-${k}`} name="region" maxLength={80} defaultValue={a.region ?? ""} className="input" />
        </div>
        <div>
          <label className="label" htmlFor={`o-post-${k}`}>Postcode</label>
          <input id={`o-post-${k}`} name="postcode" maxLength={20} defaultValue={a.postcode ?? ""} className="input" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor={`o-phone-${k}`}>Phone</label>
        <input id={`o-phone-${k}`} name="phone" type="tel" maxLength={40} defaultValue={outlet?.phone ?? ""} className="input" />
      </div>
      <div>
        <label className="label" htmlFor={`o-email-${k}`}>Email</label>
        <input id={`o-email-${k}`} name="email" type="email" maxLength={200} defaultValue={outlet?.email ?? ""} className="input" />
      </div>
      <div>
        <label className="label" htmlFor={`o-tz-${k}`}>Time zone</label>
        <select id={`o-tz-${k}`} name="timezone" defaultValue={outlet?.timezone ?? ""} className="input">
          <option value="">Same as the shop ({shopZone})</option>
          {zones.map((z) => (
            <option key={z} value={z}>{z}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-3 sm:col-span-2">
        {state?.error && <FormMessage tone="error">{state.error}</FormMessage>}
        {state?.ok && <FormMessage tone="success">{state.ok}</FormMessage>}
        <div><SubmitButton pendingLabel="Saving…">{outlet ? "Save outlet" : "Add outlet"}</SubmitButton></div>
      </div>
    </form>
  );
}
