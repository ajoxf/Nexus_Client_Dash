// Hand-worked examples for the interest-due calculation (daily-balance method).
// All data here is FAKE.
import { describe, expect, test } from "vitest";
import { interestForMonth, interestSchedule, returnToDate, type LedgerRow, type RateRow } from "@/lib/interest";

let n = 0;
const e = (entry_type: LedgerRow["entry_type"], amount: string, value_date: string, extra: Partial<LedgerRow> = {}): LedgerRow => ({
  id: `fake-${++n}`, entry_type, amount, value_date, interest_month: null, reverses_id: null, reversed_by_id: null, ...extra,
});
const onePct: RateRow[] = [{ monthly_rate: "0.010000", effective_from: "2026-01-01" }];
const s = (d: { toFixed(n: number): string } | null) => (d === null ? null : d.toFixed(2));

describe("interest due for one month", () => {
  test("constant balance all month: 100,000 × 1% = 1,000.00 (Nov, 30 days)", () => {
    const r = interestForMonth([e("capital_in", "100000.00", "2026-10-20")], onePct, "2026-11", "2026-12-15", "month");
    expect(s(r.due)).toBe("1000.00");
    expect(r.partial).toBe(false);
  });

  test("constant balance, 31-day month still gives exactly 1%", () => {
    const r = interestForMonth([e("capital_in", "100000.00", "2026-09-30")], onePct, "2026-10", "2026-12-15", "month");
    expect(s(r.due)).toBe("1000.00");
  });

  test("mid-month deposit: 100,000 from 16 Nov = 15 of 30 days → 500.00", () => {
    // 100,000 × 1% × 15/30 = 500.00
    const r = interestForMonth([e("capital_in", "100000.00", "2026-11-16")], onePct, "2026-11", "2026-12-15", "month");
    expect(s(r.due)).toBe("500.00");
  });

  test("mid-month withdrawal: 100,000 then 40,000 out on 11 Oct (31 days) → 729.03", () => {
    // days 1–10 at 100,000; days 11–31 (21 days) at 60,000
    // 1% × (100,000×10 + 60,000×21) / 31 = 1% × 2,260,000 / 31 = 729.0322… → 729.03
    const rows = [e("capital_in", "100000.00", "2026-09-01"), e("capital_out", "40000.00", "2026-10-11")];
    expect(s(interestForMonth(rows, onePct, "2026-10", "2026-12-15", "month").due)).toBe("729.03");
  });

  test("deposit and withdrawal in the same month", () => {
    // Nov (30 days): 50,000 from 1st; +30,000 on 10th; −20,000 on 21st
    // days 1–9: 50,000 (9) ; 10–20: 80,000 (11) ; 21–30: 60,000 (10)
    // 1% × (450,000 + 880,000 + 600,000)/30 = 1% × 1,930,000/30 = 643.333… → 643.33
    const rows = [
      e("capital_in", "50000.00", "2026-11-01"),
      e("capital_in", "30000.00", "2026-11-10"),
      e("capital_out", "20000.00", "2026-11-21"),
    ];
    expect(s(interestForMonth(rows, onePct, "2026-11", "2026-12-15", "month").due)).toBe("643.33");
  });

  test("rate change mid-month: 1% to 14 Nov, 1.2% from 15 Nov → 1,106.67", () => {
    // 100,000 × (0.01×14 + 0.012×16)/30 = (14,000 + 19,200)/30 = 1,106.666… → 1,106.67
    const rates = [...onePct, { monthly_rate: "0.012000", effective_from: "2026-11-15" }];
    expect(s(interestForMonth([e("capital_in", "100000.00", "2026-10-01")], rates, "2026-11", "2026-12-15", "month").due)).toBe("1106.67");
  });

  test("half-cent rounds up: 1,500.50 × 1% = 15.005 → 15.01", () => {
    expect(s(interestForMonth([e("capital_in", "1500.50", "2026-10-01")], onePct, "2026-11", "2026-12-15", "month").due)).toBe("15.01");
  });

  test("current month is partial, to the as-of date: 15 of 31 Dec days → 483.87", () => {
    // 100,000 × 1% × 15/31 = 483.870… → 483.87
    const r = interestForMonth([e("capital_in", "100000.00", "2026-10-01")], onePct, "2026-12", "2026-12-15", "month");
    expect(s(r.due)).toBe("483.87");
    expect(r.partial).toBe(true);
    expect(r.daysCounted).toBe(15);
  });

  test("no rate for days with a balance → not measured (null, shown as —), never 0.00", () => {
    const rates = [{ monthly_rate: "0.01", effective_from: "2026-11-10" }];
    const r = interestForMonth([e("capital_in", "100000.00", "2026-11-01")], rates, "2026-11", "2026-12-15", "month");
    expect(r.due).toBeNull();
    expect(r.outstanding).toBeNull();
    expect(r.note).toMatch(/No interest rate/);
  });

  test("no rate but also no balance on those days is fine (genuinely nothing due)", () => {
    const rates = [{ monthly_rate: "0.01", effective_from: "2026-11-16" }];
    expect(s(interestForMonth([e("capital_in", "100000.00", "2026-11-16")], rates, "2026-11", "2026-12-15", "month").due)).toBe("500.00");
  });

  test("a negative balance earns nothing (never negative interest)", () => {
    // Nov: 10,000 in on 1st, 15,000 out on 16th -> days 1–15 at +10,000, days 16–30 at −5,000
    // interest = 1% × 10,000 × 15/30 = 50.00; the negative days add nothing
    const rows = [e("capital_in", "10000.00", "2026-11-01"), e("capital_out", "15000.00", "2026-11-16")];
    expect(s(interestForMonth(rows, onePct, "2026-11", "2026-12-15", "month").due)).toBe("50.00");
  });

  test("interest payouts do not change the balance used for interest", () => {
    const rows = [
      e("capital_in", "100000.00", "2026-10-01"),
      e("interest_payout", "1000.00", "2026-11-05", { interest_month: "2026-10-01" }),
    ];
    expect(s(interestForMonth(rows, onePct, "2026-11", "2026-12-15", "month").due)).toBe("1000.00");
  });

  test("a reversed deposit is ignored entirely, whatever the reversal's date", () => {
    const wrong = e("capital_in", "999999.00", "2026-11-01", { reversed_by_id: "fake-rev" });
    const rev = e("reversal", "999999.00", "2026-11-20", { id: "fake-rev", reverses_id: wrong.id });
    const rows = [e("capital_in", "100000.00", "2026-10-01"), wrong, rev];
    expect(s(interestForMonth(rows, onePct, "2026-11", "2026-12-15", "month").due)).toBe("1000.00");
  });

  test("paid and outstanding: payouts are matched by the month they are for", () => {
    const rows = [
      e("capital_in", "100000.00", "2026-10-01"),
      e("interest_payout", "600.00", "2026-12-01", { interest_month: "2026-11-01" }),
      e("interest_payout", "999.00", "2026-12-02", { interest_month: "2026-10-01" }),
    ];
    const r = interestForMonth(rows, onePct, "2026-11", "2026-12-15", "month");
    expect([s(r.due), s(r.paid), s(r.outstanding)]).toEqual(["1000.00", "600.00", "400.00"]);
  });

  test("a reversed payout does not count as paid", () => {
    const p = e("interest_payout", "1000.00", "2026-12-01", { interest_month: "2026-11-01", reversed_by_id: "fake-r2" });
    const rows = [e("capital_in", "100000.00", "2026-10-01"), p, e("reversal", "1000.00", "2026-12-02", { id: "fake-r2", reverses_id: p.id })];
    expect(s(interestForMonth(rows, onePct, "2026-11", "2026-12-15", "month").paid)).toBe("0.00");
  });
});

describe("schedule", () => {
  test("one row per month from the first deposit to the as-of month, newest first", () => {
    const rows = [e("capital_in", "100000.00", "2026-10-16")];
    const sched = interestSchedule(rows, onePct, "2026-12-15", "month");
    expect(sched.map((m) => m.month)).toEqual(["2026-12", "2026-11", "2026-10"]);
    // Oct: 16 of 31 days → 100,000 × 1% × 16/31 = 516.129… → 516.13
    expect(sched.map((m) => s(m.due))).toEqual(["483.87", "1000.00", "516.13"]);
  });

  test("no entries → empty schedule", () => {
    expect(interestSchedule([], onePct, "2026-12-15", "month")).toEqual([]);
  });
});

describe("annual rates (simple: ÷ 12 per month)", () => {
  const twelvePa: RateRow[] = [{ monthly_rate: null, annual_rate: "0.120000", effective_from: "2026-01-01" }];
  test("12% p.a. gives exactly the same interest as 1% p.m.", () => {
    const entries = [e("capital_in", "100000.00", "2026-10-20"), e("capital_in", "50000.00", "2026-11-16")];
    for (const month of ["2026-10", "2026-11"]) {
      expect(s(interestForMonth(entries, twelvePa, month, "2026-12-15", "month").due)).toBe(
        s(interestForMonth(entries, onePct, month, "2026-12-15", "month").due),
      );
    }
  });
  test("10% p.a. on 100,000 for a full month = 833.33 (rounded once, at month end)", () => {
    const tenPa: RateRow[] = [{ monthly_rate: null, annual_rate: "0.100000", effective_from: "2026-01-01" }];
    const r = interestForMonth([e("capital_in", "100000.00", "2026-10-20")], tenPa, "2026-11", "2026-12-15", "month");
    expect(s(r.due)).toBe("833.33");
  });
});

describe("actual days ÷ 365 (default day count)", () => {
  const twelvePa: RateRow[] = [{ monthly_rate: null, annual_rate: "0.120000", effective_from: "2026-01-01" }];
  const due = (rows: LedgerRow[], rates: RateRow[], month: string) => s(interestForMonth(rows, rates, month, "2028-12-31", "actual_365").due);
  const held = [e("capital_in", "100000.00", "2026-01-01")];

  test("30-day month: 100,000 × 12% × 30/365 = 986.30", () => {
    expect(due(held, twelvePa, "2026-11")).toBe("986.30"); // 986.3013…
  });
  test("31-day month: 100,000 × 12% × 31/365 = 1,019.18", () => {
    expect(due(held, twelvePa, "2026-10")).toBe("1019.18"); // 1,019.1780…
  });
  test("February: 28/365 → 920.55; leap-year February still ÷ 365: 29/365 → 953.42", () => {
    expect(due(held, twelvePa, "2027-02")).toBe("920.55"); // 920.5479…
    expect(due(held, twelvePa, "2028-02")).toBe("953.42"); // 953.4246…
  });
  test("a rate entered as 1% p.m. counts as 12% p.a. under actual/365", () => {
    expect(due(held, onePct, "2026-11")).toBe("986.30");
  });
  test("deposit on 16 Nov: 15 days → 100,000 × 12% × 15/365 = 493.15", () => {
    expect(due([e("capital_in", "100000.00", "2026-11-16")], twelvePa, "2026-11")).toBe("493.15");
  });
  test("a full year at a constant balance: 12,000.01, the annual rate plus one cent of monthly rounding", () => {
    const year = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, "0")}`)
      .map((m) => interestForMonth(held, twelvePa, m, "2027-12-31", "actual_365").due!)
      .reduce((a, d) => a.plus(d));
    // Each month is rounded to the cent: 7 × (+0.0022) for 31-day months, 4 × (−0.0013) for 30-day months,
    // +0.0021 for February → +0.0117 in total, so the year is 12,000.01, not a figure that hides the rounding.
    expect(year.toFixed(2)).toBe("12000.01");
  });
  test("no rate for a day with a balance → not measured, same as the month method", () => {
    const r = interestForMonth(held, [{ monthly_rate: "0.010000", effective_from: "2026-11-10" }], "2026-11", "2026-12-15", "actual_365");
    expect(r.due).toBeNull();
  });
});

describe("effective return to date (client page)", () => {
  const twelvePa: RateRow[] = [{ monthly_rate: null, annual_rate: "0.120000", effective_from: "2026-01-01" }];
  const pct = (d: { times(n: number): { toFixed(n: number): string } } | null) => (d === null ? null : d.times(100).toFixed(2));

  test("one deposit held 30 days at 12% p.a. → 986.30 earned, effective 12.00% p.a.", () => {
    const r = returnToDate([e("capital_in", "100000.00", "2026-11-01")], twelvePa, "2026-11-30", "actual_365")!;
    expect(r.since).toBe("2026-11-01");
    expect(r.days).toBe(30);
    expect(r.averageCapital.toFixed(2)).toBe("100000.00");
    expect(s(r.interestEarned)).toBe("986.30");
    expect(pct(r.periodReturn)).toBe("0.99"); // 0.9863% over 30 days
    expect(pct(r.effectiveAnnual)).toBe("12.00");
  });

  test("a second deposit counts only for the days it was held: average capital 150,000", () => {
    // 100,000 for 15 days, 200,000 for 15 days → average 150,000; interest 986.30 + 493.15 = 1,479.45
    const rows = [e("capital_in", "100000.00", "2026-11-01"), e("capital_in", "100000.00", "2026-11-16")];
    const r = returnToDate(rows, twelvePa, "2026-11-30", "actual_365")!;
    expect(r.averageCapital.toFixed(2)).toBe("150000.00");
    expect(s(r.interestEarned)).toBe("1479.45");
    expect(pct(r.effectiveAnnual)).toBe("12.00");
  });

  test("a rate change mid-way blends: 15 days at 12% and 15 days at 6% → 9.00% p.a.", () => {
    const rates: RateRow[] = [
      { monthly_rate: null, annual_rate: "0.120000", effective_from: "2026-01-01" },
      { monthly_rate: null, annual_rate: "0.060000", effective_from: "2026-11-16" },
    ];
    const r = returnToDate([e("capital_in", "100000.00", "2026-11-01")], rates, "2026-11-30", "actual_365")!;
    expect(s(r.interestEarned)).toBe("739.73"); // 493.150… + 246.575… = 739.726…
    expect(pct(r.effectiveAnnual)).toBe("9.00");
  });

  test("the month method on a 31-day month annualises above the stated rate (1% for 31 days)", () => {
    const r = returnToDate([e("capital_in", "100000.00", "2026-10-01")], onePct, "2026-10-31", "month")!;
    expect(s(r.interestEarned)).toBe("1000.00");
    expect(pct(r.effectiveAnnual)).toBe("11.77"); // 1% × 365/31
  });

  test("no capital yet → nothing to show; a month without a rate → earned and return unknown", () => {
    expect(returnToDate([], twelvePa, "2026-11-30", "actual_365")).toBeNull();
    const r = returnToDate([e("capital_in", "100000.00", "2026-11-01")], [{ monthly_rate: "0.010000", effective_from: "2026-11-10" }], "2026-11-30", "actual_365")!;
    expect(r.interestEarned).toBeNull();
    expect(r.effectiveAnnual).toBeNull();
    expect(r.days).toBe(30);
  });
});
