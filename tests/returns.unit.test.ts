// Hand-worked examples for the return based on interest actually paid. All data here is FAKE.
import { describe, expect, test } from "vitest";
import { capitalDays, monthlyReturns, periodReturn, returnToDate } from "@/lib/returns";
import { buildStatement } from "@/lib/statement";
import type { LedgerRow } from "@/lib/interest";

let n = 0;
const e = (entry_type: LedgerRow["entry_type"], amount: string, value_date: string, extra: Partial<LedgerRow> = {}): LedgerRow => ({
  id: `fake-${++n}`, entry_type, amount, value_date, interest_month: null, reverses_id: null, reversed_by_id: null, ...extra,
});
const payout = (amount: string, month: string, paidOn: string) => e("interest_payout", amount, paidOn, { interest_month: `${month}-01` });
const pct = (d: { times(n: number): { toFixed(n: number): string } } | null) => (d === null ? null : d.times(100).toFixed(2));

describe("return for each month (payout ÷ average capital)", () => {
  test("100,000 all of November, 1,000 paid for November → 1.00% for the month, 12.17% p.a.", () => {
    const rows = [e("capital_in", "100000.00", "2026-10-01"), payout("1000.00", "2026-11", "2026-12-02")];
    const nov = monthlyReturns(rows, "2026-12-15").find((m) => m.month === "2026-11")!;
    expect(nov.status).toBe("paid");
    expect(nov.averageCapital.toFixed(2)).toBe("100000.00");
    expect(pct(nov.monthReturn)).toBe("1.00");
    expect(pct(nov.annualised)).toBe("12.17"); // 1% × 365 ÷ 30
  });

  test("900 paid for a 31-day month → 0.90%, 10.60% p.a.", () => {
    const rows = [e("capital_in", "100000.00", "2026-10-01"), payout("900.00", "2026-10", "2026-11-03")];
    const oct = monthlyReturns(rows, "2026-12-15").find((m) => m.month === "2026-10")!;
    expect(pct(oct.monthReturn)).toBe("0.90");
    expect(pct(oct.annualised)).toBe("10.60"); // 0.9% × 365 ÷ 31
  });

  test("a deposit mid-month counts only for the days held: 100,000 from 16 Nov → average 50,000", () => {
    const rows = [e("capital_in", "100000.00", "2026-11-16"), payout("500.00", "2026-11", "2026-12-01")];
    const nov = monthlyReturns(rows, "2026-12-15").find((m) => m.month === "2026-11")!;
    expect(nov.averageCapital.toFixed(2)).toBe("50000.00");
    expect(pct(nov.monthReturn)).toBe("1.00");
  });

  test("a finished month with no payout has no return yet (not 0%); the current month is in progress", () => {
    const rows = [e("capital_in", "100000.00", "2026-10-01")];
    const [dec, nov] = monthlyReturns(rows, "2026-12-15");
    expect(dec.status).toBe("in_progress");
    expect(dec.monthReturn).toBeNull();
    expect(dec.days).toBe(15);
    expect(nov.status).toBe("not_paid");
    expect(nov.monthReturn).toBeNull();
    expect(nov.paid.toFixed(2)).toBe("0.00");
  });

  test("a payout counts for the month it is for, not the month it was paid", () => {
    const rows = [e("capital_in", "100000.00", "2026-09-01"), payout("1000.00", "2026-09", "2026-11-20")];
    const m = monthlyReturns(rows, "2026-12-15");
    expect(m.find((x) => x.month === "2026-09")!.status).toBe("paid");
    expect(m.find((x) => x.month === "2026-11")!.status).toBe("not_paid");
  });

  test("cancelled entries are ignored, both capital and payouts", () => {
    const wrong = e("capital_in", "900000.00", "2026-10-01", { reversed_by_id: "fake-r1" });
    const wrongPay = payout("5000.00", "2026-11", "2026-12-01");
    wrongPay.reversed_by_id = "fake-r2";
    const rows = [e("capital_in", "100000.00", "2026-10-01"), wrong, wrongPay, payout("1000.00", "2026-11", "2026-12-01"),
      e("reversal", "900000.00", "2026-12-01", { reverses_id: wrong.id })];
    const nov = monthlyReturns(rows, "2026-12-15").find((m) => m.month === "2026-11")!;
    expect(nov.averageCapital.toFixed(2)).toBe("100000.00");
    expect(pct(nov.monthReturn)).toBe("1.00");
  });

  test("zero or negative capital earns no measurable return", () => {
    const rows = [e("capital_in", "1000.00", "2026-10-01"), e("capital_out", "5000.00", "2026-10-01"), payout("10.00", "2026-11", "2026-12-01")];
    const nov = monthlyReturns(rows, "2026-12-15").find((m) => m.month === "2026-11")!;
    expect(nov.status).toBe("no_capital");
    expect(nov.monthReturn).toBeNull();
    expect(capitalDays(rows, "2026-11-01", "2026-11-30").sum.toFixed(2)).toBe("0.00");
  });

  test("no entries → no rows", () => {
    expect(monthlyReturns([], "2026-12-15")).toEqual([]);
  });
});

describe("return to date (first deposit to the end of the last finished month)", () => {
  test("Oct–Nov, 100,000 held, 1,000 paid each month → 2,000 over 61 days = 11.97% p.a.", () => {
    const rows = [e("capital_in", "100000.00", "2026-10-01"), payout("1000.00", "2026-10", "2026-11-01"), payout("1000.00", "2026-11", "2026-12-01")];
    const r = returnToDate(rows, "2026-12-15")!;
    expect(r.since).toBe("2026-10-01");
    expect(r.through).toBe("2026-11-30"); // December is not finished, so it is left out
    expect(r.result!.days).toBe(61);
    expect(r.result!.interestPaid.toFixed(2)).toBe("2000.00");
    expect(pct(r.result!.periodReturn)).toBe("2.00");
    expect(pct(r.result!.annualised)).toBe("11.97"); // 2% × 365 ÷ 61
  });

  test("an unpaid finished month counts as nothing paid (payout-based)", () => {
    const rows = [e("capital_in", "100000.00", "2026-10-01"), payout("1000.00", "2026-10", "2026-11-01")];
    const r = returnToDate(rows, "2026-12-15")!;
    expect(r.result!.interestPaid.toFixed(2)).toBe("1000.00");
    expect(pct(r.result!.annualised)).toBe("5.98"); // 1% × 365 ÷ 61
  });

  test("on the last day of a month, that month counts as finished", () => {
    const rows = [e("capital_in", "100000.00", "2026-11-01"), payout("1000.00", "2026-11", "2026-11-30")];
    expect(returnToDate(rows, "2026-11-30")!.through).toBe("2026-11-30");
  });

  test("first deposit this month → no finished month yet; no capital → null", () => {
    const r = returnToDate([e("capital_in", "100000.00", "2026-12-03")], "2026-12-15")!;
    expect(r.through).toBeNull();
    expect(r.result).toBeNull();
    expect(returnToDate([], "2026-12-15")).toBeNull();
  });
});

describe("return over a statement period", () => {
  test("Q4 to date: deposits on different days, payouts by the month they are for", () => {
    const rows = [
      e("capital_in", "100000.00", "2026-10-01"),
      e("capital_in", "100000.00", "2026-11-01"),
      payout("1000.00", "2026-10", "2026-11-02"),
      payout("2000.00", "2026-11", "2026-12-02"),
      payout("999.00", "2026-09", "2026-10-02"), // for September: outside the period
    ];
    const r = periodReturn(rows, "2026-10-01", "2026-11-30");
    // average = (100,000 × 31 + 200,000 × 30) ÷ 61 = 149,180.33
    expect(r.averageCapital.toFixed(2)).toBe("149180.33");
    expect(r.interestPaid.toFixed(2)).toBe("3000.00");
    expect(pct(r.periodReturn)).toBe("2.01");
    expect(pct(r.annualised)).toBe("12.03");
  });

  test("nothing paid in the period → no return figure (not 0%)", () => {
    const r = periodReturn([e("capital_in", "100000.00", "2026-10-01")], "2026-10-01", "2026-11-30");
    expect(r.interestPaid.toFixed(2)).toBe("0.00");
    expect(r.periodReturn).toBeNull();
  });

  test("no capital in the period → return not measured", () => {
    const r = periodReturn([e("capital_in", "100000.00", "2026-12-01")], "2026-10-01", "2026-11-30");
    expect(r.periodReturn).toBeNull();
    expect(r.annualised).toBeNull();
  });
});

describe("statement for a period", () => {
  type Row = Parameters<typeof buildStatement>[0][number];
  const st = (entry_type: LedgerRow["entry_type"], amount: string, value_date: string, extra: Partial<Row> = {}): Row => ({
    ...e(entry_type, amount, value_date), description: null, effective_type: entry_type, ...extra,
  });

  test("opening, movements, closing and a running balance; payouts do not change the balance", () => {
    const rows = [
      st("capital_in", "100000.00", "2026-09-01"),
      st("capital_in", "50000.00", "2026-10-10"),
      st("interest_payout", "1000.00", "2026-10-02", { interest_month: "2026-09-01" }),
      st("capital_out", "20000.00", "2026-11-05"),
      st("capital_in", "7.00", "2026-12-01"), // after the period
    ];
    const s = buildStatement(rows, "2026-10-01", "2026-11-30");
    expect(s.opening.toFixed(2)).toBe("100000.00");
    expect(s.paidIn.toFixed(2)).toBe("50000.00");
    expect(s.withdrawn.toFixed(2)).toBe("20000.00");
    expect(s.closing.toFixed(2)).toBe("130000.00");
    expect(s.interestPaid.toFixed(2)).toBe("1000.00");
    expect(s.lines.map((l) => [l.row.value_date, l.balanceAfter.toFixed(2)])).toEqual([
      ["2026-10-02", "100000.00"], ["2026-10-10", "150000.00"], ["2026-11-05", "130000.00"],
    ]);
  });

  test("a correction is listed and undoes its original on its own date", () => {
    const wrong = st("capital_in", "9000.00", "2026-10-05");
    const rows = [
      st("capital_in", "100000.00", "2026-09-01"),
      { ...wrong, reversed_by_id: "fake-rev" },
      st("reversal", "9000.00", "2026-10-20", { id: "fake-rev", reverses_id: wrong.id, effective_type: "capital_in" }),
    ];
    const s = buildStatement(rows, "2026-10-01", "2026-10-31");
    expect(s.lines.map((l) => l.balanceAfter.toFixed(2))).toEqual(["109000.00", "100000.00"]);
    expect(s.paidIn.toFixed(2)).toBe("0.00"); // net of the correction
    expect(s.closing.toFixed(2)).toBe("100000.00");
  });

  test("an empty period still has opening and closing balances", () => {
    const s = buildStatement([st("capital_in", "100.00", "2026-01-01")], "2026-10-01", "2026-10-31");
    expect(s.lines).toEqual([]);
    expect(s.opening.toFixed(2)).toBe("100.00");
    expect(s.closing.toFixed(2)).toBe("100.00");
  });
});
