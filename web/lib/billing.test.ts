import { describe, expect, it } from "vitest";
import { allowances, billsWarning, daysLeft, lastDay, limitText, priceText, stateSentence, usageRows } from "./billing";

const limits = { outlets: 1, staff: 2, members: 300, bills_month: 500 };

describe("billing helpers", () => {
  it("shows the last day of a period in the shop's time zone", () => {
    // midnight 31 Dec in Kathmandu is 18:15 UTC on 30 Dec
    expect(lastDay("2026-12-30T18:15:00Z", "Asia/Kathmandu")).toBe("30 Dec 2026");
    expect(lastDay(null, "Asia/Kathmandu")).toBe("");
  });

  it("counts whole days left", () => {
    expect(daysLeft("2026-12-20T00:00:00Z", new Date("2026-12-16T12:00:00Z"))).toBe(4);
    expect(daysLeft("2026-12-10T00:00:00Z", new Date("2026-12-16T12:00:00Z"))).toBe(0);
  });

  it("words each state", () => {
    const base = { plan_name: "Growth", period_end: "2026-12-30T18:15:00Z", grace_until: "2027-01-06T18:15:00Z" };
    expect(stateSentence({ ...base, state: "trialing" }, "Asia/Kathmandu")).toContain("trial until 30 Dec 2026");
    expect(stateSentence({ ...base, state: "past_due" }, "Asia/Kathmandu")).toContain("Pay by 6 Jan 2027");
    expect(stateSentence({ ...base, state: "free", plan_name: "Free" }, "Asia/Kathmandu")).toBe("You're on the Free plan.");
    expect(stateSentence({ ...base, state: "comp", period_end: null }, "Asia/Kathmandu")).toBe("RewardCard has given you Growth free.");
  });

  it("works out usage bars", () => {
    const rows = usageRows({ limits: { ...limits, members: null }, usage: { outlets: 1, staff: 1, members: 900, bills_month: 600 } });
    expect(rows.find((r) => r.key === "outlets")).toMatchObject({ pct: 100, over: true });
    expect(rows.find((r) => r.key === "staff")).toMatchObject({ pct: 50, over: false });
    expect(rows.find((r) => r.key === "members")).toMatchObject({ limit: null, pct: 0, over: false });
    expect(rows.find((r) => r.key === "bills_month")?.pct).toBe(100);
  });

  it("warns about bills from 80%", () => {
    const e = { plan_name: "Free", limits };
    expect(billsWarning({ ...e, usage: { outlets: 0, staff: 0, members: 0, bills_month: 399 } })).toBeNull();
    expect(billsWarning({ ...e, usage: { outlets: 0, staff: 0, members: 0, bills_month: 400 } })).toContain("80%");
    expect(billsWarning({ ...e, usage: { outlets: 0, staff: 0, members: 0, bills_month: 500 } })).toContain("still go through");
    expect(billsWarning({ ...e, limits: { ...limits, bills_month: null }, usage: { outlets: 0, staff: 0, members: 0, bills_month: 9 } })).toBeNull();
  });

  it("writes limits and prices", () => {
    expect(limitText("outlets", 1)).toBe("1 outlet");
    expect(limitText("members", 5000)).toBe("5,000 members");
    expect(limitText("members", null)).toBe("Unlimited members");
    expect(limitText("bills_month", 500)).toBe("500 bills a month");
    expect(priceText(150000, "NPR", "month")).toMatch(/1,500\.00 a month$/);
    expect(priceText(null, "USD", "year")).toBe("Not on sale");
  });
});

describe("allowances", () => {
  it("maps plan rows to the limits shown on the plan cards", () => {
    const a = allowances([
      { code: "free", max_outlets: 2, max_staff: 2, max_members: 300, max_bills_month: 500, full_history: false },
      { code: "plus", max_outlets: null, max_staff: 50, max_members: null, max_bills_month: null, full_history: true },
    ]);
    expect(a.free).toEqual({ outlets: 2, staff: 2, members: 300, bills_month: 500, full_history: false });
    expect(a.plus?.outlets).toBeNull();
    expect(a.growth).toBeUndefined();
  });
});
