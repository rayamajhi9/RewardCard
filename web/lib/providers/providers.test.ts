import { describe, expect, it, vi } from "vitest";
import { emailProvider, logEmailProvider, resendProvider } from "./email";
import { logSmsProvider } from "./sms";
import { billingNotifyRecipients, notifyPaymentNotice, notifyStaffInvite, paymentNoticeEmail, staffInviteEmail } from "./notifier";

const invite = {
  merchantId: "m1",
  email: "sita@example.test",
  shop: "Himal <Cafe>",
  role: "cashier",
  invitedBy: "owner@example.test",
  siteUrl: "https://app.example/",
};

describe("email provider choice", () => {
  it("uses Resend only when a key is set", () => {
    expect(emailProvider({ RESEND_API_KEY: "re_x" }).name).toBe("resend");
    expect(emailProvider({}).name).toBe("log");
  });
});

describe("resendProvider", () => {
  it("posts the message with the key and an idempotency key", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "em_1" }), { status: 200 }));
    const r = await resendProvider("re_key", "RC <no-reply@x.test>", fetchMock as unknown as typeof fetch).send({
      to: "a@x.test",
      subject: "Hi",
      text: "Body",
      idempotencyKey: "k1",
    });
    expect(r).toEqual({ sent: true, id: "em_1" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_key");
    expect(headers["Idempotency-Key"]).toBe("k1");
    expect(JSON.parse(String(init.body))).toMatchObject({ from: "RC <no-reply@x.test>", to: ["a@x.test"], subject: "Hi" });
  });
  it("reports a failure instead of throwing", async () => {
    const bad = resendProvider("k", "f", (async () => new Response("no", { status: 422 })) as unknown as typeof fetch);
    expect(await bad.send({ to: "a@x.test", subject: "s", text: "t" })).toEqual({ sent: false, reason: "Resend answered 422" });
    const down = resendProvider("k", "f", (async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch);
    expect(await down.send({ to: "a@x.test", subject: "s", text: "t" })).toEqual({ sent: false, reason: "network down" });
  });
});

describe("log providers", () => {
  it("log the address and subject, never the body", async () => {
    const lines: string[] = [];
    const r = await logEmailProvider((l) => lines.push(l)).send({ to: "a@x.test", subject: "Code", text: "secret 123456" });
    expect(r.sent).toBe(false);
    expect(lines.join()).toContain("a***@x.test");
    expect(lines.join()).not.toContain("123456");
  });
  it("SMS logs only the last digits", async () => {
    const lines: string[] = [];
    await logSmsProvider((l) => lines.push(l)).send({ to: "+9779800000201", text: "hello" });
    expect(lines.join()).toContain("…201");
    expect(lines.join()).not.toContain("9800000");
  });
});

describe("staff invite email", () => {
  it("names the shop and role, links to sign-in, and escapes HTML", () => {
    const m = staffInviteEmail(invite);
    expect(m.subject).toBe("Join Himal <Cafe> on RewardCard");
    expect(m.text).toContain("as a cashier");
    expect(m.text).toContain("https://app.example/login?next=/dashboard");
    expect(m.html).toContain("Himal &lt;Cafe&gt;");
    expect(m.html).not.toContain("<Cafe>");
  });
  it("sends through the given provider with a per-day key", async () => {
    const send = vi.fn(async () => ({ sent: true as const }));
    await notifyStaffInvite(invite, { name: "test", send });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ to: "sita@example.test", idempotencyKey: expect.stringMatching(/^invite:m1:sita@example\.test:cashier:\d{4}-\d{2}-\d{2}$/) }),
    );
  });
});

describe("payment notice email", () => {
  const n = {
    id: "n1", reports: 1, merchantId: "m1", shop: "Momo <House>", invoice: "RC-000012", amount: "NPR 1,500.00",
    method: "eSewa", reference: "E-77", paidOn: "2026-12-17", note: null, from: "owner@example.test", siteUrl: "https://app.example.test/",
  };
  it("names the shop, invoice and a link to the shop's admin page", () => {
    const e = paymentNoticeEmail(n);
    expect(e.subject).toBe("Payment to check: Momo <House>, RC-000012");
    expect(e.text).toContain("https://app.example.test/admin/shops/m1");
    expect(e.html).toContain("Momo &lt;House&gt;");
  });
  it("removes links and line breaks from what the shop wrote", () => {
    const e = paymentNoticeEmail({ ...n, shop: "Bad\r\nBcc: x@y.test", reference: "see https://evil.test/pay", note: "go to www.evil.test now" });
    expect(e.subject).toBe("Payment to check: Bad Bcc: x@y.test, RC-000012");
    expect(e.text).not.toContain("evil.test");
    expect(e.html).not.toContain("evil.test");
  });
  it("reads recipients from BILLING_NOTIFY_EMAIL and skips bad ones", () => {
    expect(billingNotifyRecipients({ BILLING_NOTIFY_EMAIL: "a@x.test, nope, b@y.test" })).toEqual(["a@x.test", "b@y.test"]);
    expect(billingNotifyRecipients({})).toEqual([]);
  });
  it("sends one email per recipient", async () => {
    const sent: string[] = [];
    await notifyPaymentNotice(n, ["a@x.test", "b@y.test"], { name: "t", send: async (e) => { sent.push(e.to); return { sent: true }; } });
    expect(sent).toEqual(["a@x.test", "b@y.test"]);
  });
});
