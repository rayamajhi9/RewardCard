import { describe, expect, it } from "vitest";
import { formatPhone, normaliseContact, normalisePhone } from "./phone";

describe("normalisePhone", () => {
  it("reads a bare Nepali mobile as Nepal", () => {
    expect(normalisePhone("9800000201")).toBe("+9779800000201");
    expect(normalisePhone("980-000-0201", "NP")).toBe("+9779800000201");
  });
  it("keeps numbers written internationally", () => {
    expect(normalisePhone("+44 20 7946 0958", "NP")).toBe("+442079460958");
    expect(normalisePhone("00977 9800000201", "GB")).toBe("+9779800000201");
  });
  it("uses the shop's country for local numbers", () => {
    expect(normalisePhone("020 7946 0958", "GB")).toBe("+442079460958");
    expect(normalisePhone("03-1234-5678", "JP")).toBe("+81312345678");
  });
  it("refuses what isn't a phone number", () => {
    expect(normalisePhone("12345", "NP")).toBeNull();
    expect(normalisePhone("", "NP")).toBeNull();
  });
});

describe("normaliseContact", () => {
  it("lower-cases emails and leaves them otherwise alone", () => {
    expect(normaliseContact(" Sita@Example.com ")).toEqual({ contact: "sita@example.com" });
  });
  it("turns phones into E.164", () => {
    expect(normaliseContact("9800000201")).toEqual({ contact: "+9779800000201" });
  });
  it("explains a bad number", () => {
    expect(normaliseContact("12345").error).toMatch(/country code/);
    expect(normaliseContact("").error).toBe("Enter an email or phone number.");
  });
});

describe("formatPhone", () => {
  it("spaces an E.164 number for reading", () => {
    expect(formatPhone("+9779800000201")).toMatch(/^\+977 98/);
    expect(formatPhone(null)).toBe("");
  });
});
