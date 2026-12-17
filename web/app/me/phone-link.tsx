"use client";

import { useActionState } from "react";
import { Phone } from "lucide-react";
import { phoneLinkAction, type PhoneLink } from "./actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { useT } from "@/lib/i18n/client";
import { formatPhone } from "@/lib/phone";

// "Were you added at a shop with your phone?" -> a code to show at that shop's till.
export default function PhoneLinkPanel({ initial, locale }: { initial: PhoneLink | null; locale: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(phoneLinkAction, { link: initial });
  const link = state?.link ?? null;
  const until = link ? new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(new Date(link.expires)) : "";

  return (
    <section aria-labelledby="link-h" className="panel flex flex-col gap-3 p-4">
      <h2 id="link-h" className="flex items-center gap-2 font-semibold">
        <Phone aria-hidden size={16} /> {t("link.title")}
      </h2>
      {link ? (
        <form action={action} className="flex flex-col gap-2">
          <input type="hidden" name="op" value="cancel" />
          <p className="text-sm text-muted">{t("link.showCode", { phone: formatPhone(link.phone) })}</p>
          <p className="figure text-center text-4xl tracking-[0.2em]" translate="no">
            {link.code.slice(0, 3)} {link.code.slice(3)}
          </p>
          <p className="text-center text-xs text-subtle">{t("link.until", { time: until })}</p>
          {state?.error && <FormMessage tone="error">{state.error}</FormMessage>}
          <SubmitButton pending={pending} pendingLabel={t("link.cancelling")} className="btn-quiet btn-sm self-start">
            {t("link.cancel")}
          </SubmitButton>
        </form>
      ) : (
        <form action={action} className="flex flex-col gap-2">
          <input type="hidden" name="op" value="request" />
          <p className="text-sm text-muted">{t("link.body")}</p>
          <label className="label" htmlFor="link-phone">
            {t("link.phone")}
          </label>
          <input id="link-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required maxLength={40}
            placeholder="98XXXXXXXX" className="input min-h-11" />
          {state?.error && <FormMessage tone="error">{state.error}</FormMessage>}
          <SubmitButton pending={pending} pendingLabel={t("link.getting")} className="btn min-h-11">
            {t("link.get")}
          </SubmitButton>
        </form>
      )}
    </section>
  );
}
