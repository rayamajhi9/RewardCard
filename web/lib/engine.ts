// Mirrors the prototype's rules model. The authoritative maths lives in the
// database (quote_order / record_order); this file only describes rules and
// works out "next milestone" hints for display.

export type Basis = "lifetime_bracket" | "order_bracket" | "visit_bracket";

export const BASES: { kind: Basis; title: string; help: string; money: boolean }[] = [
  {
    kind: "lifetime_bracket",
    title: "Basis 1: total paid to date",
    help: "Judged on what the customer has paid in total, after point discounts.",
    money: true,
  },
  {
    kind: "order_bracket",
    title: "Basis 2: this order's amount",
    help: "Judged on this bill's amount after the point discount.",
    money: true,
  },
  {
    kind: "visit_bracket",
    title: "Basis 3: number of visits",
    help: "Judged on the visit count including this order.",
    money: false,
  },
];

export type Rule = {
  id: string;
  kind: string;
  params: { min: number; points: number; redeem_rate: number };
};

export const DEFAULT_RATE = 20;

function best(rules: Rule[], kind: Basis, value: number): Rule | undefined {
  return rules
    .filter((r) => r.kind === kind && r.params.min <= value)
    .sort((a, b) => b.params.min - a.params.min)[0];
}

// Best (lowest) points-per-unit rate a member has unlocked, ignoring the order basis.
export function unlockedRate(rules: Rule[], lifetimeMinor: number, visits: number): number {
  const rates = [best(rules, "lifetime_bracket", lifetimeMinor), best(rules, "visit_bracket", visits)]
    .map((r) => r?.params.redeem_rate)
    .filter((x): x is number => typeof x === "number" && x > 0);
  return rates.length ? Math.min(...rates) : DEFAULT_RATE;
}

// label is English (dashboard); kind/remaining/rate let customer pages translate it.
export type Milestone = { label: string; pct: number; kind: "spend" | "visits"; remaining: number; rate: number };

// Port of the prototype's getNextRateMilestone: the closest better rate to unlock.
export function nextMilestone(
  rules: Rule[],
  lifetimeMinor: number,
  visits: number,
  fmtMoney: (minor: number) => string,
): Milestone | null {
  const current = unlockedRate(rules, lifetimeMinor, visits);
  const options: (Milestone & { gap: number })[] = [];
  for (const r of rules) {
    if (r.params.redeem_rate >= current || r.params.redeem_rate <= 0) continue;
    if (r.kind === "lifetime_bracket" && r.params.min > lifetimeMinor) {
      options.push({
        label: `${fmtMoney(r.params.min - lifetimeMinor)} more spend to ${r.params.redeem_rate} pts per unit`,
        pct: Math.min(100, Math.round((lifetimeMinor / r.params.min) * 100)),
        kind: "spend",
        remaining: r.params.min - lifetimeMinor,
        rate: r.params.redeem_rate,
        gap: (r.params.min - lifetimeMinor) / Math.max(1, r.params.min),
      });
    }
    if (r.kind === "visit_bracket" && r.params.min > visits) {
      const d = r.params.min - visits;
      options.push({
        label: `${d} more ${d === 1 ? "visit" : "visits"} to ${r.params.redeem_rate} pts per unit`,
        pct: Math.min(100, Math.round((visits / r.params.min) * 100)),
        kind: "visits",
        remaining: d,
        rate: r.params.redeem_rate,
        gap: d / Math.max(1, r.params.min),
      });
    }
  }
  options.sort((a, b) => a.gap - b.gap);
  if (!options[0]) return null;
  const { gap: _gap, ...best } = options[0];
  void _gap;
  return best;
}
