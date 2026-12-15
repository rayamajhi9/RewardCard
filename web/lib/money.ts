// Money is stored in minor units (paisa, cents). Inputs and display use major units.
export function toMinor(major: string | number): number {
  const n = typeof major === "number" ? major : Number(String(major).replace(/,/g, ""));
  if (!Number.isFinite(n) || n < 0) throw new Error("Enter a valid amount");
  return Math.round(n * 100);
}

export function formatMoney(minor: number | null | undefined, currency = "NPR"): string {
  const value = (minor ?? 0) / 100;
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, minimumFractionDigits: 2 }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

export function formatPoints(n: number | null | undefined): string {
  return new Intl.NumberFormat("en").format(n ?? 0);
}
