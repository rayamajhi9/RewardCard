"use client";

import { useActionState, useState, useTransition } from "react";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { activateShop, saveBranding, saveDirectory, saveProfile, saveProgramme, type SaveResult } from "./actions";
import { DEFAULT_ACCENT, brandColorProblem, brandStyle } from "@/lib/brand";
import { LANGUAGES, LANGUAGE_NAMES } from "@/lib/i18n";

export type MerchantSettings = {
  name: string;
  legal_name: string | null;
  country: string;
  contact_email: string | null;
  contact_phone: string | null;
  brand_color: string | null;
  logo_url: string | null;
  card_name: string | null;
  default_language: string;
  max_redeem_pct: number | null;
  reward_value_loss: "warn" | "block";
  listed: boolean;
};

function Result({ state }: { state: SaveResult }) {
  if (!state) return null;
  return state.error ? <FormMessage tone="error">{state.error}</FormMessage> : <FormMessage tone="success">{state.ok}</FormMessage>;
}

export function ProfileForm({ m, countries }: { m: MerchantSettings; countries: { code: string; name: string }[] }) {
  const [state, action] = useActionState(saveProfile, null);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div>
        <label className="label" htmlFor="s-name">Business name</label>
        <input id="s-name" name="name" required maxLength={120} defaultValue={m.name} className="input" />
      </div>
      <div>
        <label className="label" htmlFor="s-legal">Registered name <span className="text-subtle">(optional)</span></label>
        <input id="s-legal" name="legal_name" maxLength={200} defaultValue={m.legal_name ?? ""} className="input" />
      </div>
      <div>
        <label className="label" htmlFor="s-country">Country</label>
        <select id="s-country" name="country" defaultValue={m.country} className="input">
          {countries.map((c) => (
            <option key={c.code} value={c.code}>{c.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="s-email">Contact email <span className="text-subtle">(optional)</span></label>
        <input id="s-email" name="contact_email" type="email" maxLength={200} defaultValue={m.contact_email ?? ""} className="input" />
      </div>
      <div>
        <label className="label" htmlFor="s-phone">Contact phone <span className="text-subtle">(optional)</span></label>
        <input id="s-phone" name="contact_phone" type="tel" maxLength={40} defaultValue={m.contact_phone ?? ""} className="input" />
      </div>
      <div className="flex flex-col gap-3 sm:col-span-2">
        <Result state={state} />
        <div><SubmitButton pendingLabel="Saving…">Save details</SubmitButton></div>
      </div>
    </form>
  );
}

export function BrandingForm({ m }: { m: MerchantSettings }) {
  const [state, action] = useActionState(saveBranding, null);
  const [color, setColor] = useState(m.brand_color ?? DEFAULT_ACCENT);
  const [cardName, setCardName] = useState(m.card_name ?? "");
  const problem = brandColorProblem(color.toLowerCase());
  const shown = cardName.trim() || m.name;
  return (
    <form action={action} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="grid gap-4">
        <div>
          <label className="label" htmlFor="s-card">Name on the card <span className="text-subtle">(optional)</span></label>
          <input id="s-card" name="card_name" maxLength={60} value={cardName} onChange={(e) => setCardName(e.target.value)}
            placeholder={m.name} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="s-color">Brand colour</label>
          <div className="flex gap-2">
            <input aria-label="Pick a colour" type="color" value={color} onChange={(e) => setColor(e.target.value)}
              className="h-10 w-12 cursor-pointer rounded-[var(--radius-control)] border border-line-input bg-surface p-1" />
            <input id="s-color" name="brand_color" value={color} onChange={(e) => setColor(e.target.value.trim())}
              aria-invalid={Boolean(problem)} aria-describedby="s-color-help" className="input font-mono" maxLength={7} />
          </div>
          <p id="s-color-help" className={`mt-1 text-xs ${problem ? "text-danger" : "text-subtle"}`}>
            {problem ?? "Used for buttons and highlights on your customer pages. It must be dark enough for white text."}
          </p>
        </div>
        <div>
          <label className="label" htmlFor="s-logo">Logo link <span className="text-subtle">(optional, https)</span></label>
          <input id="s-logo" name="logo_url" type="url" maxLength={500} defaultValue={m.logo_url ?? ""}
            placeholder="https://…/logo.png" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="s-lang">Customer page language</label>
          <select id="s-lang" name="default_language" defaultValue={m.default_language} className="input"
            aria-describedby="s-lang-help">
            {LANGUAGES.map((l) => (
              <option key={l} value={l} lang={l}>{LANGUAGE_NAMES[l] ?? l}</option>
            ))}
          </select>
          <p id="s-lang-help" className="mt-1 text-xs text-subtle">
            Used when a customer hasn&apos;t picked a language and their phone asks for one we don&apos;t have. Customers
            can change it on their card. Staff pages stay in English.
          </p>
        </div>
        <Result state={state} />
        <div><SubmitButton pendingLabel="Saving…">Save branding</SubmitButton></div>
      </div>
      <div aria-label="Preview" style={problem ? undefined : brandStyle(color.toLowerCase())}
        className="flex flex-col gap-3 rounded-[var(--radius-panel)] border border-line bg-surface-muted p-4">
        <p className="text-xs font-medium text-subtle">Preview</p>
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="grid size-8 place-items-center rounded-[var(--radius-control)] bg-accent text-sm font-semibold text-on-accent">
            {shown.slice(0, 1).toUpperCase()}
          </span>
          <span className="truncate font-semibold">{shown}</span>
        </div>
        <span className="btn pointer-events-none">Claim reward</span>
        <span className="text-sm font-medium text-accent">See all rewards</span>
      </div>
    </form>
  );
}

export function ProgrammeForm({ m }: { m: MerchantSettings }) {
  const [state, action] = useActionState(saveProgramme, null);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div>
        <label className="label" htmlFor="s-cap">Most of a bill points can pay <span className="text-subtle">(%)</span></label>
        <input id="s-cap" name="max_redeem_pct" type="text" inputMode="numeric" pattern="[0-9]*" maxLength={3}
          defaultValue={m.max_redeem_pct ?? ""} placeholder="No limit" className="input" aria-describedby="s-cap-help" />
        <p id="s-cap-help" className="mt-1 text-xs text-subtle">Leave empty to let points pay the whole bill.</p>
      </div>
      <fieldset>
        <legend className="label">When a reward is worth more than the bill</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="reward_value_loss" value="warn" defaultChecked={m.reward_value_loss === "warn"} className="check" />
          Warn the cashier, but allow it
        </label>
        <label className="mt-1 flex items-center gap-2 text-sm">
          <input type="radio" name="reward_value_loss" value="block" defaultChecked={m.reward_value_loss === "block"} className="check" />
          Don&apos;t allow it
        </label>
      </fieldset>
      <div className="flex flex-col gap-3 sm:col-span-2">
        <Result state={state} />
        <div><SubmitButton pendingLabel="Saving…">Save programme settings</SubmitButton></div>
      </div>
    </form>
  );
}

export function DirectoryForm({ m, active }: { m: MerchantSettings; active: boolean }) {
  const [state, action] = useActionState(saveDirectory, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="listed" defaultChecked={m.listed} className="check mt-0.5" aria-describedby="s-dir-help" />
        <span>List my shop in the RewardCard directory</span>
      </label>
      <p id="s-dir-help" className="text-xs text-subtle">
        Anyone can then find your shop at /shops by name or city, and join from there. The directory shows your card name,
        logo and the city of your first outlet, nothing else.
        {!active && " It appears once the shop is open."}
      </p>
      <Result state={state} />
      <div><SubmitButton pendingLabel="Saving…">Save directory choice</SubmitButton></div>
    </form>
  );
}

export function ActivateButton() {
  const [state, setState] = useState<SaveResult>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <div>
        <button type="button" className="btn" disabled={pending} onClick={() => start(async () => setState(await activateShop()))}>
          {pending ? "Opening…" : "Open the shop to customers"}
        </button>
      </div>
      <Result state={state} />
    </div>
  );
}
