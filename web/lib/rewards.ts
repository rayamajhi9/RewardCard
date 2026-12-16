import { formatMoney } from "./money";
import { translator, type T } from "./i18n";

export type Reward = {
  id: string;
  name: string;
  description: string | null;
  kind: "item" | "percent_off" | "amount_off";
  value: number | null;
  points_cost: number;
  stock: number | null;
  min_bill_minor?: number | null;
  active: boolean;
};

// English by default (dashboard); customer pages pass their translator.
export function rewardSummary(r: Pick<Reward, "kind" | "value">, currency: string, t: T = translator("en")): string {
  if (r.kind === "percent_off") return t("rewards.percentOff", { value: r.value ?? 0 });
  if (r.kind === "amount_off") return t("rewards.amountOff", { amount: formatMoney(r.value ?? 0, currency) });
  return r.value ? t("rewards.freeItemWorth", { amount: formatMoney(r.value, currency) }) : t("rewards.freeItem");
}
