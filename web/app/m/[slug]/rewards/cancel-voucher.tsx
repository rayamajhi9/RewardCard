"use client";

import { ActionButton } from "@/components/ui/confirm-action";
import { useT } from "@/lib/i18n/client";
import { cancelMyVoucher } from "../actions";

export default function CancelVoucher({ slug, id, points }: { slug: string; id: string; points: string }) {
  const t = useT();
  return (
    <ActionButton
      action={cancelMyVoucher}
      fields={{ slug, id }}
      label={t("cancel.button")}
      pendingLabel={t("cancel.pending")}
      className="btn-ghost btn-sm self-start -ml-2.5"
      success={t("cancel.done", { points })}
      confirm={{
        title: t("cancel.confirmTitle"),
        body: t("cancel.confirmBody", { points }),
        confirmLabel: t("cancel.confirm"),
        danger: true,
      }}
    />
  );
}
