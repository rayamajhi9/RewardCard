import { formatMoney } from "./money";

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

export function rewardSummary(r: Pick<Reward, "kind" | "value">, currency: string): string {
  if (r.kind === "percent_off") return `${r.value ?? 0}% off the bill`;
  if (r.kind === "amount_off") return `${formatMoney(r.value ?? 0, currency)} off the bill`;
  return r.value ? `Free item (worth ${formatMoney(r.value, currency)})` : "Free item";
}
