// One place to tell people things, so callers don't pick channels themselves.
// Today: staff invites by email. Customer inbox messages are written by SQL
// functions (notifications table), not from here.
import { emailProvider, type EmailProvider, type SendResult } from "./email";

export type StaffInvite = { merchantId: string; email: string; shop: string; role: string; invitedBy: string | null; siteUrl: string };

const ROLE_NAMES: Record<string, string> = {
  owner: "an owner",
  admin: "an admin",
  outlet_manager: "an outlet manager",
  cashier: "a cashier",
  staff: "staff",
};

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function staffInviteEmail(i: StaffInvite) {
  const role = ROLE_NAMES[i.role] ?? i.role;
  const login = `${i.siteUrl.replace(/\/$/, "")}/login?next=/dashboard`;
  const by = i.invitedBy ? `${i.invitedBy} invited you` : "You've been invited";
  const subject = `Join ${i.shop} on RewardCard`;
  const text = [
    `${by} to join ${i.shop} on RewardCard as ${role}.`,
    "",
    `Sign in with this email address (${i.email}) within 7 days to accept:`,
    login,
    "",
    "No password needed: we'll email you a code. If you weren't expecting this, you can ignore this email.",
  ].join("\n");
  const html = `<p>${escape(by)} to join <strong>${escape(i.shop)}</strong> on RewardCard as ${escape(role)}.</p>
<p>Sign in with this email address (${escape(i.email)}) within 7 days to accept:</p>
<p><a href="${escape(login)}">Sign in to RewardCard</a></p>
<p style="color:#666">No password needed: we'll email you a code. If you weren't expecting this, you can ignore this email.</p>`;
  return { subject, text, html };
}

export async function notifyStaffInvite(i: StaffInvite, provider: EmailProvider = emailProvider()): Promise<SendResult> {
  const { subject, text, html } = staffInviteEmail(i);
  // one email per shop, address and role a day, however often the form is sent
  const day = new Date().toISOString().slice(0, 10);
  const idempotencyKey = `invite:${i.merchantId}:${i.email}:${i.role}:${day}`;
  return provider.send({ to: i.email, subject, text, html, idempotencyKey });
}

// "I've paid" from a shop owner: tell RewardCard so someone checks the bank or
// wallet and records the payment in /admin. Recipients come from
// BILLING_NOTIFY_EMAIL (comma-separated), never from the request.
export type PaymentNotice = {
  id: string;
  reports: number;
  merchantId: string;
  shop: string;
  invoice: string;
  amount: string;
  method: string;
  reference: string;
  paidOn: string;
  note: string | null;
  from: string | null;
  siteUrl: string | null;
};

export function billingNotifyRecipients(env: Record<string, string | undefined> = process.env): string[] {
  return (env.BILLING_NOTIFY_EMAIL ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s))
    .slice(0, 5);
}

// shop-written text goes to the people who record payments: no links, no line breaks in the subject
const noLinks = (s: string) => s.replace(/(https?:\/\/|www\.)\S*/gi, "[link removed]").slice(0, 200);
const oneLine = (s: string) => s.replace(/[\r\n\t]+/g, " ");

export function paymentNoticeEmail(raw: PaymentNotice) {
  const n = { ...raw, shop: oneLine(raw.shop), reference: noLinks(oneLine(raw.reference)), note: raw.note ? noLinks(raw.note) : null };
  const link = n.siteUrl ? `${n.siteUrl.replace(/\/$/, "")}/admin/shops/${n.merchantId}` : null;
  const subject = `Payment to check: ${n.shop}, ${n.invoice}`;
  const lines = [
    `${n.shop} says they paid ${n.invoice} (${n.amount}).`,
    "",
    `Method: ${n.method}`,
    `Their reference: ${n.reference}`,
    `Paid on: ${n.paidOn}`,
    ...(n.note ? [`Note: ${n.note}`] : []),
    ...(n.from ? [`Sent by: ${n.from}`] : []),
    "",
    "Check your bank or wallet, then record the payment (or say it wasn't found) on the shop's page:",
    link ?? "RewardCard admin > Shops",
  ];
  const html = `<p><strong>${escape(n.shop)}</strong> says they paid ${escape(n.invoice)} (${escape(n.amount)}).</p>
<ul><li>Method: ${escape(n.method)}</li><li>Their reference: ${escape(n.reference)}</li><li>Paid on: ${escape(n.paidOn)}</li>${
    n.note ? `<li>Note: ${escape(n.note)}</li>` : ""
  }${n.from ? `<li>Sent by: ${escape(n.from)}</li>` : ""}</ul>
<p>Check your bank or wallet, then record the payment (or say it wasn't found) on the shop's page${
    link ? `: <a href="${escape(link)}">open in RewardCard admin</a>` : "."
  }</p>`;
  return { subject, text: lines.join("\n"), html };
}

export async function notifyPaymentNotice(
  n: PaymentNotice,
  recipients: string[] = billingNotifyRecipients(),
  provider: EmailProvider = emailProvider(),
): Promise<SendResult[]> {
  const { subject, text, html } = paymentNoticeEmail(n);
  // one email per notice version, so a retried action can't send twice
  return Promise.all(recipients.map((to) => provider.send({ to, subject, text, html, idempotencyKey: `notice:${n.id}:${n.reports}:${to}` })));
}
