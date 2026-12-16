"use client";

import { ActionButton } from "@/components/ui/confirm-action";
import { cancelMyVoucher } from "../actions";

export default function CancelVoucher({ slug, id, points }: { slug: string; id: string; points: string }) {
  return (
    <ActionButton
      action={cancelMyVoucher}
      fields={{ slug, id }}
      label="Cancel and get points back"
      pendingLabel="Cancelling…"
      className="btn-ghost btn-sm self-start -ml-2.5"
      success={`Voucher cancelled. ${points} points are back on your card.`}
      confirm={{
        title: "Cancel this voucher?",
        body: `The code stops working and ${points} points go back on your card.`,
        confirmLabel: "Cancel voucher",
        danger: true,
      }}
    />
  );
}
