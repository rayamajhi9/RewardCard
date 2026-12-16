"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { ROLE_LABELS, type Role } from "@/lib/permissions";
import { changeRole, inviteStaff } from "./actions";

export type OutletChoice = { id: string; name: string };

const OUTLET_ROLES = ["outlet_manager", "cashier", "staff"];

export const ROLE_HELP: Record<Role, string> = {
  owner: "Everything, including other owners",
  admin: "Everything except owners",
  outlet_manager: "Runs one outlet: sales, voids, its cashiers",
  cashier: "Records sales at one outlet",
  staff: "Looks up customers at one outlet",
};

// Outlet picker shown for outlet roles. An outlet manager always invites to their own outlet.
function OutletField({
  role,
  outlets,
  fixedOutlet,
  id,
  defaultValue,
}: {
  role: string;
  outlets: OutletChoice[];
  fixedOutlet: OutletChoice | null;
  id: string;
  defaultValue?: string | null;
}) {
  if (!OUTLET_ROLES.includes(role)) return null;
  if (fixedOutlet) {
    return (
      <p className="text-sm text-muted">
        At <span className="font-medium text-ink">{fixedOutlet.name}</span>
      </p>
    );
  }
  if (outlets.length <= 1) return null;
  return (
    <div>
      <label className="label" htmlFor={id}>Outlet</label>
      <select id={id} name="outlet" required defaultValue={defaultValue ?? ""} className="input">
        <option value="" disabled>
          Choose an outlet
        </option>
        {outlets.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </div>
  );
}

export function InviteForm({
  roles,
  outlets,
  fixedOutlet,
}: {
  roles: Role[];
  outlets: OutletChoice[];
  fixedOutlet: OutletChoice | null;
}) {
  const [state, action] = useActionState(inviteStaff, null);
  const [role, setRole] = useState<string>(roles.includes("cashier") ? "cashier" : roles[0]);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2" key={state?.ok ?? "form"}>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="inv-email">Email</label>
        <input id="inv-email" name="email" type="email" required autoComplete="off" maxLength={200} className="input" />
      </div>
      <div>
        <label className="label" htmlFor="inv-role">Role</label>
        <select id="inv-role" name="role" value={role} onChange={(e) => setRole(e.target.value)} className="input">
          {roles.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}: {ROLE_HELP[r]}
            </option>
          ))}
        </select>
      </div>
      <OutletField role={role} outlets={outlets} fixedOutlet={fixedOutlet} id="inv-outlet" />
      <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center">
        <SubmitButton pendingLabel="Inviting…">Invite</SubmitButton>
        <FormMessage tone={state?.error ? "error" : "success"}>{state?.error ?? state?.ok}</FormMessage>
      </div>
    </form>
  );
}

export function RoleForm({
  staffId,
  current,
  currentOutlet,
  roles,
  outlets,
  fixedOutlet,
}: {
  staffId: string;
  current: Role;
  currentOutlet: string | null;
  roles: Role[];
  outlets: OutletChoice[];
  fixedOutlet: OutletChoice | null;
}) {
  const [state, action] = useActionState(changeRole, null);
  const [role, setRole] = useState<string>(current);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={staffId} />
      <div>
        <label className="label" htmlFor={`r-${staffId}`}>Role</label>
        <select id={`r-${staffId}`} name="role" value={role} onChange={(e) => setRole(e.target.value)} className="input">
          {roles.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </div>
      <OutletField role={role} outlets={outlets} fixedOutlet={fixedOutlet} id={`ro-${staffId}`} defaultValue={currentOutlet} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SubmitButton pendingLabel="Saving…" className="btn-quiet btn-sm">
          Save role
        </SubmitButton>
        <FormMessage tone={state?.error ? "error" : "success"}>{state?.error ?? state?.ok}</FormMessage>
      </div>
    </form>
  );
}
