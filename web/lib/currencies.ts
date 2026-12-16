// Mirrors the currencies table (supabase/migrations/20261216170000_currencies.sql).
// The database is the authority; this copy lets forms and formatting work
// without a round trip. lib/currencies.test.ts checks the two lists agree.
export const CURRENCIES = {
  NPR: { exponent: 2, name: "Nepalese rupee" },
  INR: { exponent: 2, name: "Indian rupee" },
  BDT: { exponent: 2, name: "Bangladeshi taka" },
  BTN: { exponent: 2, name: "Bhutanese ngultrum" },
  LKR: { exponent: 2, name: "Sri Lankan rupee" },
  PKR: { exponent: 2, name: "Pakistani rupee" },
  AED: { exponent: 2, name: "UAE dirham" },
  QAR: { exponent: 2, name: "Qatari riyal" },
  SAR: { exponent: 2, name: "Saudi riyal" },
  KWD: { exponent: 3, name: "Kuwaiti dinar" },
  OMR: { exponent: 3, name: "Omani rial" },
  BHD: { exponent: 3, name: "Bahraini dinar" },
  MYR: { exponent: 2, name: "Malaysian ringgit" },
  SGD: { exponent: 2, name: "Singapore dollar" },
  THB: { exponent: 2, name: "Thai baht" },
  JPY: { exponent: 0, name: "Japanese yen" },
  KRW: { exponent: 0, name: "South Korean won" },
  HKD: { exponent: 2, name: "Hong Kong dollar" },
  AUD: { exponent: 2, name: "Australian dollar" },
  NZD: { exponent: 2, name: "New Zealand dollar" },
  GBP: { exponent: 2, name: "British pound" },
  EUR: { exponent: 2, name: "Euro" },
  USD: { exponent: 2, name: "US dollar" },
  CAD: { exponent: 2, name: "Canadian dollar" },
} as const;

export type CurrencyCode = keyof typeof CURRENCIES;

export function isCurrency(code: string): code is CurrencyCode {
  return Object.hasOwn(CURRENCIES, code);
}

// decimals in the currency; 2 for anything unknown, which the database refuses anyway
export function exponentOf(code: string): number {
  return isCurrency(code) ? CURRENCIES[code].exponent : 2;
}

// minor units in one whole unit: 100 for NPR, 1 for JPY, 1000 for KWD
export function unitOf(code: string): number {
  return 10 ** exponentOf(code);
}
