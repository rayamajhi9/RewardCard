// Outgoing email. Resend when RESEND_API_KEY is set (the same account that
// sends sign-in codes through Supabase SMTP), otherwise a log-only stand-in so
// local development and preview deployments never send real mail.
export type Email = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  // Resend keeps one send per key for 24 hours, so a retried action can't send twice
  idempotencyKey?: string;
};
export type SendResult = { sent: true; id?: string } | { sent: false; reason: string };

export interface EmailProvider {
  readonly name: string;
  send(email: Email): Promise<SendResult>;
}

export function resendProvider(apiKey: string, from: string, fetchImpl: typeof fetch = fetch): EmailProvider {
  return {
    name: "resend",
    async send(email) {
      try {
        const res = await fetchImpl("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            ...(email.idempotencyKey ? { "Idempotency-Key": email.idempotencyKey } : {}),
          },
          body: JSON.stringify({ from, to: [email.to], subject: email.subject, text: email.text, html: email.html }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) return { sent: false, reason: `Resend answered ${res.status}` };
        const body = (await res.json().catch(() => ({}))) as { id?: string };
        return { sent: true, id: body.id };
      } catch (e) {
        return { sent: false, reason: (e as Error).message };
      }
    },
  };
}

export function logEmailProvider(log: (line: string) => void = console.info): EmailProvider {
  return {
    name: "log",
    async send(email) {
      // a masked address and the subject only: bodies can hold sign-in links
      log(`[email:log] to=${maskEmail(email.to)} subject=${JSON.stringify(email.subject)}`);
      return { sent: false, reason: "Email isn't set up (no RESEND_API_KEY)." };
    },
  };
}

// "sita@example.test" -> "s***@example.test"
export function maskEmail(address: string): string {
  const at = address.lastIndexOf("@");
  return at > 0 ? `${address[0]}***${address.slice(at)}` : "***";
}

export function emailProvider(env: Record<string, string | undefined> = process.env): EmailProvider {
  const key = env.RESEND_API_KEY;
  const from = env.EMAIL_FROM || "RewardCard <no-reply@hamroworkshop.com>";
  return key ? resendProvider(key, from) : logEmailProvider();
}
