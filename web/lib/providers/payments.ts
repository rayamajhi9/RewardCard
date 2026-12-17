// Payments for shop subscriptions (Phase 4). Interface only: the provider is
// not chosen yet (Stripe may not serve Nepali businesses). Nothing calls this.
export type Money = { minor: number; currency: string };

export type CheckoutRequest = {
  merchantId: string;
  plan: string;
  amount: Money;
  successUrl: string;
  cancelUrl: string;
};

export interface PaymentProvider {
  readonly name: string;
  createCheckout(req: CheckoutRequest): Promise<{ url: string; reference: string }>;
  // verifies and parses a provider webhook; returns null when the signature is wrong
  parseWebhook(rawBody: string, headers: Headers): Promise<{ reference: string; status: "paid" | "failed" } | null>;
}

export const noPaymentProvider: PaymentProvider = {
  name: "none",
  async createCheckout() {
    throw new Error("Payments aren't set up yet.");
  },
  async parseWebhook() {
    return null;
  },
};

// Manual payments (Phase 4): eSewa and Khalti have no autopay and Stripe doesn't
// serve Nepal, so shops pay each invoice themselves and a RewardCard owner records
// it in /admin. BILLING_PAYMENT_DETAILS holds RewardCard's bank, eSewa or Khalti
// details as plain text (one item per line); it is shown on the Billing page.
export function manualPaymentDetails(): string[] {
  return (process.env.BILLING_PAYMENT_DETAILS ?? "")
    .split(/\\n|\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 12);
}

// Who to contact when a payment hasn't been switched on. BILLING_HELP_WHATSAPP is a
// phone number with country code (e.g. +9779800000000); BILLING_HELP_EMAIL an address.
// Either may be empty; the Billing page then leaves that way out.
export function billingHelp(): { whatsapp: string | null; email: string | null } {
  const wa = (process.env.BILLING_HELP_WHATSAPP ?? "").replace(/[^\d+]/g, "");
  const email = (process.env.BILLING_HELP_EMAIL ?? "").trim();
  return {
    whatsapp: /^\+?\d{7,15}$/.test(wa) ? wa : null,
    email: /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email) ? email : null,
  };
}
