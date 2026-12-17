"use client";

import { DialogForm } from "@/app/admin/dialog-form";
import { renameMember } from "../actions";

// Staff change the name their shop uses for this member; other shops never see it.
export function RenameMember({ membership, name }: { membership: string; name: string | null }) {
  return (
    <DialogForm
      label="Change name"
      title="Name at this shop"
      intro="Your shop's staff and the customer can see this name; other shops can't. The customer's own name on their RewardCard account doesn't change."
      submitLabel="Save name"
      action={renameMember}
    >
      <input type="hidden" name="membership" value={membership} />
      <div>
        <label className="label" htmlFor="rn-name">Name</label>
        <input id="rn-name" name="name" maxLength={120} defaultValue={name ?? ""} className="input" autoComplete="off" />
      </div>
    </DialogForm>
  );
}
