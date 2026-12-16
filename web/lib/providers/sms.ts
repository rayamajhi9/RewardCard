// Outgoing SMS. Only an interface and a log-only stand-in for now: the Nepali
// gateway (Sparrow SMS, Aakash SMS or another) is chosen later (plan, question 9).
import type { SendResult } from "./email";

export type Sms = { to: string; text: string }; // to: E.164, like +9779800000000

export interface SmsProvider {
  readonly name: string;
  send(sms: Sms): Promise<SendResult>;
}

export function logSmsProvider(log: (line: string) => void = console.info): SmsProvider {
  return {
    name: "log",
    async send(sms) {
      // last 3 digits only, so logs don't collect phone numbers
      log(`[sms:log] to=…${sms.to.slice(-3)} chars=${sms.text.length}`);
      return { sent: false, reason: "SMS isn't set up yet." };
    },
  };
}

export function smsProvider(): SmsProvider {
  return logSmsProvider();
}
