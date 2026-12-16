import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CURRENCIES, exponentOf, unitOf } from "./currencies";

// the SQL seed is the authority; this mirror must list the same codes and exponents
const sql = readFileSync(path.join(__dirname, "../../supabase/migrations/20261216170000_currencies.sql"), "utf8");
const seeded = Object.fromEntries([...sql.matchAll(/\('([A-Z]{3})', (\d), '[^']+'\)/g)].map((m) => [m[1], Number(m[2])]));

describe("currencies mirror", () => {
  it("matches the database seed", () => {
    const mirror = Object.fromEntries(Object.entries(CURRENCIES).map(([c, v]) => [c, v.exponent]));
    expect(mirror).toEqual(seeded);
  });
  it("matches what Intl knows about each currency", () => {
    // CLDR shows some currencies without their ISO decimals in everyday use;
    // formatMoney always uses the ISO exponent, so these are expected to differ
    const displayDiffers = new Set(["PKR"]);
    for (const code of Object.keys(CURRENCIES).filter((c) => !displayDiffers.has(c))) {
      const digits = new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits;
      expect([code, digits]).toEqual([code, exponentOf(code)]);
    }
  });
  it("gives minor units per whole unit", () => {
    expect([unitOf("JPY"), unitOf("NPR"), unitOf("KWD")]).toEqual([1, 100, 1000]);
  });
});
