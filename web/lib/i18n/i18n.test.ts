import { describe, expect, it } from "vitest";
import { en } from "./en";
import { DICTIONARIES, fromAcceptLanguage, pickLanguage, translator } from "./index";

describe("translator", () => {
  const t = translator("en");
  it("fills placeholders", () => {
    expect(t("card.joinTitle", { shop: "Himal Cafe" })).toBe("Join Himal Cafe rewards");
  });
  it("leaves unknown placeholders alone", () => {
    expect(t("card.worth")).toBe("Worth about {amount} off");
  });
  it("picks plural forms by count", () => {
    expect(t("card.milestoneVisits", { count: 1, rate: 20 })).toBe("1 more visit to 20 pts per unit");
    expect(t("card.milestoneVisits", { count: 3, rate: 20 })).toBe("3 more visits to 20 pts per unit");
  });
});

describe("Nepali", () => {
  const t = translator("ne");
  it("translates with the same placeholders", () => {
    expect(t("card.joinTitle", { shop: "Himal Cafe" })).toBe("Himal Cafe रिवार्डमा सदस्य बन्नुहोस्");
  });
  it("is picked from the browser or the shop default", () => {
    expect(fromAcceptLanguage("ne-NP,ne;q=0.9,en;q=0.8")).toBe("ne");
    expect(pickLanguage({ acceptLanguage: "fr", shopDefault: "ne" })).toBe("ne");
    expect(pickLanguage({ customer: "en", acceptLanguage: "ne", shopDefault: "ne" })).toBe("en");
  });
  it("keeps Latin digits", () => {
    expect(t("tabs.top")).toBe("शीर्ष 10");
  });
});

describe("pickLanguage", () => {
  it("prefers the customer's saved choice", () => {
    expect(pickLanguage({ customer: "en", cookie: "xx", acceptLanguage: "fr", shopDefault: "ne" })).toBe("en");
  });
  it("falls back to English for languages we don't have", () => {
    expect(pickLanguage({ customer: "fr", acceptLanguage: "de-DE,de;q=0.9" })).toBe("en");
  });
  it("reads Accept-Language by weight", () => {
    expect(fromAcceptLanguage("de;q=0.5, en-GB;q=0.8")).toBe("en");
    expect(fromAcceptLanguage("de, fr;q=0.8")).toBeNull();
    expect(fromAcceptLanguage("en;q=0")).toBeNull();
  });
});

describe("dictionaries", () => {
  it("every language has the same keys and placeholders as English", () => {
    const vars = (s: unknown) => JSON.stringify(s).match(/\{\w+\}/g)?.sort() ?? [];
    for (const dict of Object.values(DICTIONARIES)) {
      expect(Object.keys(dict).sort()).toEqual(Object.keys(en).sort());
      for (const key of Object.keys(en) as (keyof typeof en)[]) {
        expect([key, ...new Set(vars(dict[key]))]).toEqual([key, ...new Set(vars(en[key]))]);
      }
    }
  });
});
