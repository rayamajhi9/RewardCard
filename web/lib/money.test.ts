import { describe, expect, it } from "vitest";
import { formatMoney as fmt, fromMinor, minorToDecimal, minorToInput, toMinor } from "./money";

describe("toMinor", () => {
  it("uses the currency's decimals", () => {
    expect(toMinor("1,234.50", "NPR")).toBe(123450);
    expect(toMinor("1234", "JPY")).toBe(1234);
    expect(toMinor("12.345", "KWD")).toBe(12345);
  });
  it("refuses more decimals than the currency has", () => {
    expect(() => toMinor("12.5", "JPY")).toThrow("JPY amounts have no decimals");
    expect(() => toMinor("1.234", "NPR")).toThrow("at most 2 decimals");
    expect(toMinor("1.230", "NPR")).toBe(123);
  });
  it("refuses junk and negatives", () => {
    expect(() => toMinor("", "NPR")).toThrow();
    expect(() => toMinor("abc", "NPR")).toThrow();
    expect(() => toMinor("-5", "NPR")).toThrow();
  });
  it("round-trips through fromMinor for exponents 0, 2 and 3", () => {
    for (const [cur, v] of [["JPY", 98765], ["NPR", 98765], ["KWD", 98765]] as const) {
      expect(toMinor(String(fromMinor(v, cur)), cur)).toBe(v);
    }
  });
});

// Intl puts a no-break space between a currency code and the number
const formatMoney = (...a: Parameters<typeof fmt>) => fmt(...a).replace(/\u00a0/g, " ");

describe("formatMoney", () => {
  it("shows NPR and INR with lakh grouping", () => {
    expect(formatMoney(10000000, "NPR")).toBe("NPR 1,00,000.00");
    expect(formatMoney(12345650, "INR")).toBe("₹1,23,456.50");
  });
  it("shows each currency's own decimals", () => {
    expect(formatMoney(1234, "JPY")).toBe("¥1,234");
    expect(formatMoney(12345, "KWD")).toBe("KWD 12.345");
    expect(formatMoney(150, "USD")).toBe("$1.50");
  });
  it("treats null as zero", () => {
    expect(formatMoney(null, "NPR")).toBe("NPR 0.00");
  });
});

describe("CSV and form values", () => {
  it("writes the currency's decimals without grouping", () => {
    expect(minorToDecimal(123450, "NPR")).toBe("1234.50");
    expect(minorToDecimal(1234, "JPY")).toBe("1234");
    expect(minorToDecimal(12345, "KWD")).toBe("12.345");
  });
  it("leaves empty form values empty", () => {
    expect(minorToInput(null, "NPR")).toBe("");
    expect(minorToInput(2500, "NPR")).toBe("25");
  });
});
