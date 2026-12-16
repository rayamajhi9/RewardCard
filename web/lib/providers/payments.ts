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
