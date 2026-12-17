// Shop billing (Phase 4). The database decides plans, limits and states
// (billing_status, entitlements, billing_overview); these helpers only word and
// lay out what it returns.
import { formatMoney } from "./money";

export type PlanCode = "free" | "growth" | "plus";
export type BillingState = "free" | "trialing" | "active" | "canceling" | "past_due" | "comp";
export type Interval = "month" | "year";

export type Limits = { outlets: number | null; staff: number | null; members: number | null; bills_month: number | null };

export type Entitlements = {
  plan: PlanCode;
  plan_name: string;
  state: BillingState;
  period_end: string | null;
  grace_until: string | null;
  cancel_at_period_end: boolean;
  subscribed_plan: PlanCode;
  limits: Limits;
  usage: Record<keyof Limits, number>;
  features: { full_history: boolean; api: boolean; network: boolean };
};

export type Invoice = {
  id: string;
  reference: string;
  plan: PlanCode;
  interval: Interval;
  currency: string;
  list_minor: number;
  discount_minor: number;
  amount_minor: number;
  promotion: string | null;
  status: "open" | "paid" | "void";
  created_at: string;
};

export type Payment = {
  id: string;
  kind: "payment" | "refund";
  amount_minor: number;
  currency: string;
  method: string;
  reference: string;
  paid_at: string;
  covers_start: string | null;
  covers_end: string | null;
  invoice: string | null;
};

// "I've paid" from the shop owner, waiting for RewardCard to check it
export type PaymentNotice = {
  id: string;
  method: string;
  reference: string;
  paid_on: string;
  note: string | null;
  reports: number;
  created_by_email: string | null;
  updated_at: string;
  dismissed_at: string | null;
  dismiss_reason: string | null;
};

export type BillingOverview = Entitlements & {
  can_manage: boolean;
  interval: Interval | null;
  price_currency: string;
  price_minor: number | null;
  pay_currency: string;
  prices: { plan: PlanCode; interval: Interval; amount_minor: number }[];
  open_invoice: Invoice | null;
  invoices: Invoice[];
  payments: Payment[];
};

export const PLAN_ORDER: PlanCode[] = ["free", "growth", "plus"];
export const PLAN_NAMES: Record<PlanCode, string> = { free: "Free", growth: "Growth", plus: "Plus" };

// what each plan allows, read from the plans table (RewardCard owners can change it)
export type PlanAllowance = Limits & { full_history: boolean };
export type PlanRow = {
  code: PlanCode;
  max_outlets: number | null;
  max_staff: number | null;
  max_members: number | null;
  max_bills_month: number | null;
  full_history: boolean;
};
export const PLAN_COLUMNS = "code, max_outlets, max_staff, max_members, max_bills_month, full_history";

export function allowances(rows: PlanRow[]): Partial<Record<PlanCode, PlanAllowance>> {
  const out: Partial<Record<PlanCode, PlanAllowance>> = {};
  for (const r of rows) {
    out[r.code] = { outlets: r.max_outlets, staff: r.max_staff, members: r.max_members, bills_month: r.max_bills_month, full_history: r.full_history };
  }
  return out;
}

export const METHOD_NAMES: Record<string, string> = {
  bank: "Bank transfer",
  esewa: "eSewa",
  khalti: "Khalti",
  cash: "Cash",
  other: "Other",
};

const LIMIT_LABELS: Record<keyof Limits, [string, string]> = {
  outlets: ["outlet", "outlets"],
  staff: ["staff member", "staff members"],
  members: ["member", "members"],
  bills_month: ["bill this month", "bills this month"],
};

const num = (n: number) => new Intl.NumberFormat("en").format(n);

// A period ends at midnight in the shop's time zone, so its last day is the day before.
export function lastDay(endIso: string | null, timeZone: string): string {
  if (!endIso) return "";
  const d = new Date(new Date(endIso).getTime() - 1000);
  return new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short", year: "numeric" }).format(d);
}

// the calendar day of a moment, in the shop's time zone
export function formatDay(iso: string | null, timeZone: string): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
}

export function daysLeft(endIso: string | null, now = new Date()): number {
  if (!endIso) return Infinity;
  return Math.max(0, Math.ceil((new Date(endIso).getTime() - now.getTime()) / 86_400_000));
}

// One plain sentence about where the shop stands.
export function stateSentence(e: Pick<Entitlements, "state" | "plan_name" | "period_end" | "grace_until">, timeZone: string): string {
  const until = lastDay(e.period_end, timeZone);
  switch (e.state) {
    case "trialing":
      return `You're on a free ${e.plan_name} trial until ${until}. Choose a plan to keep ${e.plan_name} after that, or you'll move to Free.`;
    case "active":
      return `Your ${e.plan_name} plan is paid until ${until}.`;
    case "canceling":
      return `Your ${e.plan_name} plan ends on ${until}. After that you'll be on Free.`;
    case "past_due":
      return `Your ${e.plan_name} plan ended on ${until} and hasn't been renewed. Pay by ${lastDay(e.grace_until, timeZone)} to keep it, or you'll move to Free.`;
    case "comp":
      return e.period_end
        ? `RewardCard has given you ${e.plan_name} free until ${until}.`
        : `RewardCard has given you ${e.plan_name} free.`;
    default:
      return "You're on the Free plan.";
  }
}

export type UsageRow = { key: keyof Limits; label: string; used: number; limit: number | null; pct: number; over: boolean };

export function usageRows(e: Pick<Entitlements, "limits" | "usage">): UsageRow[] {
  return (Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((key) => {
    const used = e.usage[key] ?? 0;
    const limit = e.limits[key];
    return {
      key,
      label: LIMIT_LABELS[key][1],
      used,
      limit,
      pct: limit ? Math.min(100, Math.round((used / limit) * 100)) : 0,
      over: limit !== null && used >= limit,
    };
  });
}

// "3 outlets", "Unlimited members", "1 outlet"
export function limitText(key: keyof Limits, limit: number | null): string {
  const [one, many] = LIMIT_LABELS[key];
  const word = key === "bills_month" ? (limit === 1 ? "bill a month" : "bills a month") : limit === 1 ? one : many;
  return limit === null ? `Unlimited ${key === "bills_month" ? "bills" : many}` : `${num(limit)} ${word}`;
}

export function usageText(r: UsageRow): string {
  return r.limit === null ? `${num(r.used)} (no limit)` : `${num(r.used)} of ${num(r.limit)}`;
}

// The monthly bill warning: null below 80%.
export function billsWarning(e: Pick<Entitlements, "limits" | "usage" | "plan_name">): string | null {
  const limit = e.limits.bills_month;
  if (!limit) return null;
  const used = e.usage.bills_month ?? 0;
  if (used * 5 < limit * 4) return null; // below 80%
  const pct = Math.floor((used / limit) * 100);
  return used >= limit
    ? `You've passed this month's ${num(limit)} bills on ${e.plan_name}. Sales still go through, but please upgrade.`
    : `You've used ${pct}% of this month's ${num(limit)} bills on ${e.plan_name}. Sales are never blocked.`;
}

export function priceFor(prices: BillingOverview["prices"], plan: PlanCode, interval: Interval): number | null {
  return prices.find((p) => p.plan === plan && p.interval === interval)?.amount_minor ?? null;
}

export function priceText(minor: number | null, currency: string, interval: Interval): string {
  if (minor === null) return "Not on sale";
  return `${formatMoney(minor, currency)} a ${interval}`;
}

// How full a limit is: amber from 80%, red once it's reached.
export type UsageLevel = "ok" | "near" | "full";
export function usageLevel(r: Pick<UsageRow, "used" | "limit">): UsageLevel {
  if (r.limit === null || r.limit <= 0) return r.limit === 0 && r.used > 0 ? "full" : "ok";
  if (r.used >= r.limit) return "full";
  return r.used * 5 >= r.limit * 4 ? "near" : "ok";
}

// One short line under a usage bar, or null when there's room. Bills are never
// blocked, so their wording differs from outlets, staff and members.
export function usageHint(r: UsageRow): string | null {
  const level = usageLevel(r);
  if (level === "ok") return null;
  if (r.key === "bills_month") {
    return level === "full" ? "Over this month's limit. Sales still go through." : "Nearly at this month's limit.";
  }
  return level === "full" ? `Limit reached. Upgrade to add more ${r.label}.` : "Nearly at your limit.";
}

// When the plan ends or renews, in one line.
export function renewalText(e: Pick<Entitlements, "state" | "period_end" | "grace_until">, timeZone: string): string {
  const until = lastDay(e.period_end, timeZone);
  switch (e.state) {
    case "free":
      return "No expiry";
    case "trialing":
      return `Trial ends ${until}`;
    case "active":
      return `Paid until ${until}`;
    case "canceling":
      return `Ends ${until}`;
    case "past_due":
      return `Pay by ${lastDay(e.grace_until, timeZone)}`;
    case "comp":
      return e.period_end ? `Free until ${until}` : "No expiry";
  }
}

export const INVOICE_STATUS: Record<Invoice["status"], [string, string]> = {
  open: ["Payment pending", "badge-warning"],
  paid: ["Paid", "badge-success"],
  void: ["Cancelled", "badge-neutral"],
};

// A line of RewardCard's payment details, with the number in it (if any) to copy.
// "eSewa: 9800000000 (Shop Owner)" -> copy 9800000000 as "Copy eSewa number".
export type PaymentLine = { text: string; copy: { value: string; label: string } | null };
export function paymentLines(lines: string[]): PaymentLine[] {
  return lines.map((text) => {
    const m = text.match(/(?<![\d-])\d[\d -]{5,22}\d(?![\d-])/);
    const value = m ? m[0].replace(/[ -]/g, "") : null;
    if (!value || value.length < 7) return { text, copy: null };
    const lower = text.toLowerCase();
    const label = lower.includes("esewa")
      ? "Copy eSewa number"
      : lower.includes("khalti")
        ? "Copy Khalti number"
        : /bank|account|a\/c/.test(lower)
          ? "Copy account number"
          : "Copy number";
    return { text, copy: { value, label } };
  });
}

// A promo code taken off every paid plan, from billing_quote
export type Quote = { plan: PlanCode; interval: Interval; list_minor: number; discount_minor: number; amount_minor: number };
export function quoteFor(quotes: Quote[] | undefined, plan: PlanCode, interval: Interval): Quote | null {
  return quotes?.find((q) => q.plan === plan && q.interval === interval) ?? null;
}
