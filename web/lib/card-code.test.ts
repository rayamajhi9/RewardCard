import { describe, expect, it } from "vitest";
import { formatCardCode, parseCardCode } from "./card-code";

describe("card codes", () => {
  it("reads a code typed in any case, with a space or dash", () => {
    expect(parseCardCode("ABCD EFGH")).toBe("ABCDEFGH");
    expect(parseCardCode(" abcd-efg2 ")).toBe("ABCDEFG2");
  });
  it("refuses what can't be a code", () => {
    expect(parseCardCode("ABCDEFG")).toBeNull();
    expect(parseCardCode("ABCDEFGO")).toBeNull(); // no O
    expect(parseCardCode("ABCDEFG1")).toBeNull(); // no 1
    expect(parseCardCode("9841234567")).toBeNull();
  });
  it("shows the code in two groups", () => {
    expect(formatCardCode("ABCDEFGH")).toBe("ABCD EFGH");
  });
});
