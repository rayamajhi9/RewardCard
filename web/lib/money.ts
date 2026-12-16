import { exponentOf, unitOf } from "./currencies";

// Money is stored in integer minor units (paisa, cents, fils) of the shop's
// currency. Inputs and display use whole units with the currency's own
// number of decimals: 2 for NPR, 0 for JPY, 3 for KWD.

// Number style: NPR and INR use lakh grouping (1,00,000); others use the shop's
// locale, or plain English grouping when it has none.
export function moneyLocale(currency: string, locale?: string | null): string {
  if (locale) return locale;
  return currency === "NPR" || currency === "INR" ? "en-IN" : "en";
}

// "1,234.5" in whole units -> minor units. Refuses more decimals than the currency has.
export function toMinor(major: string | number, currency = "NPR"): number {
  const text = typeof major === "number" ? String(major) : String(major).replace(/,/g, "").trim();
  const n = Number(text);
  if (text === "" || !Number.isFinite(n) || n < 0) throw new Error("Enter a valid amount");
  const exp = exponentOf(currency);
  const decimals = text.includes(".") ? text.split(".")[1].replace(/0+$/, "").length : 0;
  if (decimals > exp) {
    throw new Error(exp === 0 ? `${currency} amounts have no decimals` : `${currency} amounts have at most ${exp} decimals`);
  }
  return Math.round(n * unitOf(currency));
}

// minor units -> a plain number in whole units, for form fields and CSV
export function fromMinor(minor: number | null | undefined, currency = "NPR"): number {
  return (minor ?? 0) / unitOf(currency);
}

// minor units -> "1234.50" (always the currency's decimals, no grouping), for CSV
export function minorToDecimal(minor: number | null | undefined, currency = "NPR"): string {
  return fromMinor(minor, currency).toFixed(exponentOf(currency));
}

// minor units -> a form field value: "1234.5", "1234", "" for none
export function minorToInput(minor: number | null | undefined, currency = "NPR"): string {
  return minor ? String(fromMinor(minor, currency)) : "";
}

export function formatMoney(minor: number | null | undefined, currency = "NPR", locale?: string | null): string {
  const value = fromMinor(minor, currency);
  try {
    return new Intl.NumberFormat(moneyLocale(currency, locale), {
      style: "currency",
      currency,
      minimumFractionDigits: exponentOf(currency),
      maximumFractionDigits: exponentOf(currency),
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(exponentOf(currency))}`;
  }
}

export function formatPoints(n: number | null | undefined, locale?: string | null): string {
  return new Intl.NumberFormat(locale || "en").format(n ?? 0);
}
