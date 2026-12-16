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
