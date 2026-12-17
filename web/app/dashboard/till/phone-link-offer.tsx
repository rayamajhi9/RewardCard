"use client";

import { useEffect, useState } from "react";
import { Link2, Loader2 } from "lucide-react";
import type { createClient } from "@/lib/supabase/client";

// Shown under the picked member when a RewardCard account is waiting to link this
// phone-enrolled card. The customer shows the 6-digit code from My cards.
export function PhoneLinkOffer({
  supabase,
  merchantId,
  membershipId,
  onLinked,
}: {
  supabase: ReturnType<typeof createClient>;
  merchantId: string;
  membershipId: string;
  onLinked: () => void;
}) {
  const [offer, setOffer] = useState<{ id: string; on: boolean } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    supabase
      .rpc("till_phone_link_offer", { p_merchant: merchantId, p_membership: membershipId })
      .then(({ data }) => live && setOffer({ id: membershipId, on: data === true }));
    return () => {
      live = false;
    };
  }, [supabase, merchantId, membershipId]);

  if (msg?.tone === "success") {
    return (
      <p role="status" className="card flex items-center gap-2 py-3 text-sm text-success">
        <Link2 aria-hidden size={16} /> {msg.text}
      </p>
    );
  }
  if (!offer || offer.id !== membershipId || !offer.on) return null;

  async function link() {
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase.rpc("till_link_phone", {
      p_merchant: merchantId,
      p_membership: membershipId,
      p_code: code,
    });
    setBusy(false);
    if (error) return setMsg({ tone: "error", text: error.message });
    if (data === "wrong_code") {
      setCode("");
      return setMsg({ tone: "error", text: "That code doesn't match. Check it on the customer's phone. After 5 wrong tries they need a new code." });
    }
    setMsg({ tone: "success", text: "Card linked to the customer's RewardCard account." });
    onLinked();
  }

  return (
    <div className="card flex flex-col gap-2">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Link2 aria-hidden size={16} /> This customer can link this card to their RewardCard account
      </p>
      <p className="text-xs text-subtle">Only if this is the person this card belongs to: ask for the 6-digit code on their phone under My cards, then type it here. Only this shop&apos;s card moves.</p>
      <div className="flex gap-2">
        <label className="sr-only" htmlFor="link-code">
          Link code
        </label>
        <input
          id="link-code"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={7}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="123 456"
          className="input figure w-32 tracking-widest"
        />
        <button type="button" className="btn-quiet" disabled={busy || code.replace(/\D/g, "").length !== 6} onClick={link}>
          {busy && <Loader2 aria-hidden size={16} className="animate-spin motion-reduce:animate-none" />}
          Link card
        </button>
      </div>
      {msg && <p className="text-sm text-danger">{msg.text}</p>}
    </div>
  );
}
