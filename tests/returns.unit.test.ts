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

  test("an unpaid finished month is left out until paid; an unpaid month BETWEEN paid ones counts as nothing paid", () => {
    const rows = [e("capital_in", "100000.00", "2026-10-01"), payout("1000.00", "2026-10", "2026-11-01")];
    const r = returnToDate(rows, "2026-12-15")!;
    expect(r.through).toBe("2026-10-31");
    expect(pct(r.result!.annualised)).toBe("11.77"); // 1% × 365 ÷ 31
    // October unpaid, November paid: both months count, so the gap lowers the return.
    const gap = [e("capital_in", "100000.00", "2026-10-01"), payout("1000.00", "2026-11", "2026-12-01")];
    expect(pct(returnToDate(gap, "2026-12-15")!.result!.annualised)).toBe("5.98"); // 1% × 365 ÷ 61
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

describe("breakdown: balance × days (each deposit from its own date)", () => {
  test("10,000 from 16 Dec and 200,000 from 24 Dec → 10,000 × 8 days and 210,000 × 8 days", async () => {
    const { balanceSteps, monthlyReturns } = await import("@/lib/returns");
    const rows = [e("capital_in", "10000.00", "2026-12-16"), e("capital_in", "200000.00", "2026-12-24")];
    const steps = balanceSteps(rows, "2026-12-01", "2026-12-31");
    expect(steps.map((s) => [s.from, s.to, s.days, s.balance.toFixed(2), s.balanceDays.toFixed(2)])).toEqual([
      ["2026-12-16", "2026-12-23", 8, "10000.00", "80000.00"],
      ["2026-12-24", "2026-12-31", 8, "210000.00", "1680000.00"],
    ]);
    // Interest at 12% a year on those days: (80,000 + 1,680,000) × 0.12 ÷ 365 = 578.63 → yearly return 12.00%.
    const paid = [...rows, { ...e("interest_payout", "578.63", "2027-01-05"), interest_month: "2026-12-01" }];
    const dec = monthlyReturns(paid, "2027-01-10").find((m) => m.month === "2026-12")!;
    expect(dec.balanceDays.toFixed(2)).toBe("1760000.00");
    expect(dec.closingBalance.toFixed(2)).toBe("210000.00");
    expect(dec.annualised!.times(100).toFixed(2)).toBe("12.00");
  });
});

describe("breakdown with a withdrawal", () => {
  test("a withdrawal lowers the balance from its own date; interest due and return both follow it", async () => {
    const { balanceSteps } = await import("@/lib/returns");
    const { interestForMonth } = await import("@/lib/interest");
    const rows = [e("capital_in", "10000.00", "2026-12-16"), e("capital_in", "200000.00", "2026-12-24"), e("capital_out", "50000.00", "2026-12-28")];
    const steps = balanceSteps(rows, "2026-12-01", "2026-12-31");
    expect(steps.map((s) => [s.from, s.to, s.days, s.balance.toFixed(2), s.change.toFixed(2)])).toEqual([
      ["2026-12-16", "2026-12-23", 8, "10000.00", "10000.00"],
      ["2026-12-24", "2026-12-27", 4, "210000.00", "200000.00"],
      ["2026-12-28", "2026-12-31", 4, "160000.00", "-50000.00"],
    ]);
    const due = interestForMonth(rows, [{ monthly_rate: null, annual_rate: "0.12", effective_from: "2026-01-01" }], "2026-12", "2027-01-10", "actual_365");
    expect(due.steps.map((s) => s.change.toFixed(2))).toEqual(["10000.00", "200000.00", "-50000.00"]);
    // (10,000 × 8 + 210,000 × 4 + 160,000 × 4) × 0.12 ÷ 365 = 1,560,000 × 0.12 ÷ 365 = 512.88
    expect(due.due!.toFixed(2)).toBe("512.88");
    // Control: without the withdrawal the same month is 578.63.
    expect(interestForMonth(rows.slice(0, 2), [{ monthly_rate: null, annual_rate: "0.12", effective_from: "2026-01-01" }], "2026-12", "2027-01-10", "actual_365").due!.toFixed(2)).toBe("578.63");
  });
});

describe("return to date stops at the last paid month", () => {
  test("a finished but unpaid month does not lower the return; once paid it is included", async () => {
    const { returnToDate } = await import("@/lib/returns");
    const base = [e("capital_in", "100000.00", "2026-10-01"), payout("1000.00", "2026-10", "2026-11-03")];
    const before = returnToDate(base, "2026-12-03")!; // November finished, not paid yet
    expect(before.through).toBe("2026-10-31");
    const after = returnToDate([...base, payout("1000.00", "2026-11", "2026-12-04")], "2026-12-04")!;
    expect(after.through).toBe("2026-11-30");
    expect(after.result!.interestPaid.toFixed(2)).toBe("2000.00");
  });
});

describe("sharing a month's interest across runs of days", () => {
  test("shares follow balance × days and add up exactly to the interest paid", async () => {
    const { balanceSteps, shareInterest } = await import("@/lib/returns");
    const { D } = await import("@/lib/money");
    const rows = [e("capital_in", "10000.00", "2026-12-16"), e("capital_in", "200000.00", "2026-12-24")];
    const shares = shareInterest(new D("578.63"), balanceSteps(rows, "2026-12-01", "2026-12-31"));
    expect(shares.map((x) => x.toFixed(2))).toEqual(["26.30", "552.33"]); // 80,000 : 1,680,000
    // Rounding: 100.00 over three equal runs → 33.33, 33.33, 33.34 (still adds up to 100.00).
    const three = [e("capital_in", "1000.00", "2026-12-01"), e("capital_in", "1000.00", "2026-12-11"), e("capital_out", "1000.00", "2026-12-21")];
    const st = balanceSteps(three, "2026-12-01", "2026-12-30").map((s) => ({ ...s, balanceDays: new D(1) }));
    expect(shareInterest(new D("100.00"), st).map((x) => x.toFixed(2))).toEqual(["33.33", "33.33", "33.34"]);
  });
});
