import { describe, expect, test } from "vitest";
import { formatMoney, formatRate, parseAmount } from "@/lib/money";
import { formatDate, formatDateTime, formatMonth, isValidTimezone, monthsBetween, todayIn, tzLabel, tzOffset } from "@/lib/dates";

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
    expect(formatRate("0.01")).toBe("1.00%");
    expect(formatRate("0.0125")).toBe("1.25%");
    expect(formatRate(null)).toBe("—");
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
