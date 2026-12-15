import { describe, expect, test } from "vitest";
import { formatAmount, formatMoney, formatRate, parseAmount, parseRatePercent, sharedCurrency } from "@/lib/money";
import { formatDate, formatDateTime, formatMonth, isValidTimezone, monthsBetween, todayIn, tzLabel, tzOffset } from "@/lib/dates";

describe("amounts under a currency heading", () => {
  test("no code, grouped, two decimals, exact rounding", () => {
    expect(formatAmount("100000")).toBe("100,000.00");
    expect(formatAmount("2833.335")).toBe("2,833.34");
    expect(formatAmount("-20.5")).toBe("−20.50");
    expect(formatAmount("0")).toBe("0.00");
  });
  test("unmeasured is a dash, not 0.00", () => {
    expect(formatAmount(null)).toBe("—");
    expect(formatAmount(undefined)).toBe("—");
  });
  test("heading currency only when every row shares it", () => {
    expect(sharedCurrency(["USD", "USD"])).toBe("USD");
    expect(sharedCurrency(["USD", "EUR"])).toBeNull();
    expect(sharedCurrency([])).toBeNull();
  });
});

describe("money", () => {
  test("formats with currency and thousands separators", () => {
    expect(formatMoney("100000", "USD")).toBe("USD 100,000.00");
    expect(formatMoney("1234567.891", "USD")).toBe("USD 1,234,567.89");
    expect(formatMoney("-20.5", "USD")).toBe("−USD 20.50");
  });
  test("unmeasured is a dash, never 0.00; a real zero is 0.00", () => {
    expect(formatMoney(null, "USD")).toBe("—");
    expect(formatMoney(undefined, "USD")).toBe("—");
    expect(formatMoney("10", null)).toBe("—");
    expect(formatMoney("0", "USD")).toBe("USD 0.00");
  });
  test("exact decimal arithmetic (no float drift)", () => {
    expect(formatMoney("0.30000000000000004", "USD")).toBe("USD 0.30");
  });
  test("parses typed amounts strictly", () => {
    expect(parseAmount("12,345.6")).toBe("12345.60");
    expect(parseAmount("0")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
    expect(parseAmount("1.234")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("1e5")).toBeNull();
  });
  test("rate", () => {
    expect(formatRate({ monthly_rate: "0.01" }, "monthly")).toBe("1.00% p.m.");
    expect(formatRate({ monthly_rate: "0.0125" }, "monthly")).toBe("1.25% p.m.");
    expect(formatRate(null, "annual")).toBe("—");
  });
});

describe("dates", () => {
  test("unambiguous dates", () => {
    expect(formatDate("2026-12-15")).toBe("15 Dec 2026");
    expect(formatDate("2026-01-05")).toBe("5 Jan 2026");
    expect(formatDate(null)).toBe("—");
    expect(formatMonth("2026-11-01")).toBe("Nov 2026");
  });
  test("GST is UTC+4: 21:30 UTC on 14 Dec is already 15 Dec in Dubai", () => {
    const t = new Date("2026-12-14T21:30:00Z");
    expect(todayIn("Asia/Dubai", t)).toBe("2026-12-15");
    expect(formatDateTime(t, "Asia/Dubai")).toBe("15 Dec 2026, 01:30 GST");
  });
  test("other timezones follow the admin's setting", () => {
    const t = new Date("2026-12-14T21:30:00Z");
    expect(todayIn("Europe/London", t)).toBe("2026-12-14");
    expect(formatDateTime(t, "Europe/London")).toBe("14 Dec 2026, 21:30 GMT");
    expect(formatDateTime(t, "Asia/Singapore")).toBe("15 Dec 2026, 05:30 SGT");
    expect(tzOffset("Asia/Dubai", t)).toBe("UTC+4");
    expect(tzLabel("Asia/Tokyo", t)).toMatch(/GMT\+9|JST/);
  });
  test("timezone names are validated", () => {
    expect(isValidTimezone("Asia/Dubai")).toBe(true);
    expect(isValidTimezone("Mars/Olympus")).toBe(false);
  });
  test("months between, across a year end", () => {
    expect(monthsBetween("2026-11-20", "2027-02-01")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  });
});

import { csvCell } from "@/lib/csv";
describe("csv", () => {
  test("neutralises spreadsheet formulas and quotes separators", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell("100000.00")).toBe("100000.00");
    expect(csvCell(null)).toBe("");
  });
});

describe("rates per month or per annum (simple, 12 months)", () => {
  test("1% p.m. shows as 12.00% p.a., and back", () => {
    expect(formatRate({ monthly_rate: "0.010000", annual_rate: null }, "annual")).toBe("12.00% p.a.");
    expect(formatRate({ monthly_rate: null, annual_rate: "0.120000" }, "monthly")).toBe("1.00% p.m.");
    expect(formatRate({ monthly_rate: null, annual_rate: "0.120000" }, "annual")).toBe("12.00% p.a.");
  });
  test("an annual rate is kept exactly; the monthly view shows up to 4 decimals", () => {
    expect(formatRate({ monthly_rate: null, annual_rate: "0.100000" }, "annual")).toBe("10.00% p.a.");
    expect(formatRate({ monthly_rate: null, annual_rate: "0.100000" }, "monthly")).toBe("0.8333% p.m.");
  });
  test("a row with no rate is a dash", () => {
    expect(formatRate({ monthly_rate: null, annual_rate: null }, "annual")).toBe("—");
  });
  test("typed percentages are parsed on the chosen basis, with its own limit", () => {
    expect(parseRatePercent("12", "annual")).toBe("0.120000");
    expect(parseRatePercent("12%", "annual")).toBe("0.120000");
    expect(parseRatePercent("120", "annual")).toBe("1.200000");
    expect(parseRatePercent("121", "annual")).toBeNull();
    expect(parseRatePercent("1", "monthly")).toBe("0.010000");
    expect(parseRatePercent("12", "monthly")).toBeNull();
    expect(parseRatePercent("abc", "annual")).toBeNull();
  });
});
