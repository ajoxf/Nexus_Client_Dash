// Hand-worked examples for the fund dashboard figures. All data here is FAKE.
// Uses the "month" day count so the numbers are easy to check by hand (a full month = 1%).
import { describe, expect, test } from "vitest";
import { fundSummary, type ClientBook } from "@/lib/portfolio";
import type { LedgerRow, RateRow } from "@/lib/interest";

let n = 0;
const e = (entry_type: LedgerRow["entry_type"], amount: string, value_date: string, extra: Partial<LedgerRow> = {}): LedgerRow => ({
  id: `fake-${++n}`, entry_type, amount, value_date, interest_month: null, reverses_id: null, reversed_by_id: null, ...extra,
});
const onePct: RateRow[] = [{ monthly_rate: "0.010000", effective_from: "2026-01-01" }];
const s = (d: { toFixed(n: number): string } | null | undefined) => (d === null || d === undefined ? null : d.toFixed(2));

// FAKE Client A: 100,000 from 1 Sep, paid Sep interest. FAKE Client B: 50,000 from 16 Oct, nothing paid.
const A: ClientBook = {
  id: "a", name: "FAKE Client A", rates: onePct,
  ledger: [e("capital_in", "100000.00", "2026-09-01"), e("interest_payout", "1000.00", "2026-10-02", { interest_month: "2026-09-01" })],
};
const B: ClientBook = { id: "b", name: "FAKE Client B", rates: onePct, ledger: [e("capital_in", "50000.00", "2026-10-16")] };

describe("fund summary", () => {
  const f = fundSummary([A, B], "2026-12-15", "month");

  test("AUM, holdings and shares today", () => {
    expect(s(f.aum)).toBe("150000.00");
    expect(f.clientsWithCapital).toBe(2);
    expect(f.holdings.map((h) => [h.name, s(h.balance), h.share!.times(100).toFixed(2)])).toEqual([
      ["FAKE Client A", "100000.00", "66.67"],
      ["FAKE Client B", "50000.00", "33.33"],
    ]);
  });

  test("weighted rate and the annual interest at today's capital and rates", () => {
    expect(f.weightedMonthlyRate!.toFixed(4)).toBe("0.0100");
    expect(s(f.annualInterestRunRate)).toBe("18000.00"); // 150,000 × 1% × 12
  });

  test("month by month: opening, flows, closing, interest due and paid", () => {
    expect(f.months.map((m) => [m.month, s(m.opening), s(m.capitalIn), s(m.closing), s(m.interestDue), s(m.interestPaid), s(m.interestOutstanding), m.partial])).toEqual([
      ["2026-09", "0.00", "100000.00", "100000.00", "1000.00", "1000.00", "0.00", false],
      // B from 16 Oct: 50,000 × 1% × 16/31 = 258.06
      ["2026-10", "100000.00", "50000.00", "150000.00", "1258.06", "0.00", "1258.06", false],
      ["2026-11", "150000.00", "0.00", "150000.00", "1500.00", "0.00", "1500.00", false],
      // to 15 Dec: 1,000 × 15/31 = 483.87 and 500 × 15/31 = 241.94
      ["2026-12", "150000.00", "0.00", "150000.00", "725.81", "0.00", "725.81", true],
    ]);
  });

  test("payable alerts: finished months only, per client, largest first", () => {
    expect(s(f.payable)).toBe("2758.06"); // A: Oct + Nov 2,000.00; B: Oct + Nov 758.06
    expect(f.payables.map((p) => [p.name, s(p.amount), p.months.map((m) => m.month), p.payableSince])).toEqual([
      ["FAKE Client A", "2000.00", ["2026-10", "2026-11"], "2026-11-01"],
      ["FAKE Client B", "758.06", ["2026-10", "2026-11"], "2026-11-01"],
    ]);
    expect(s(f.accruedThisMonth)).toBe("725.81");
  });

  test("year to date", () => {
    expect([s(f.ytd.capitalIn), s(f.ytd.capitalOut), s(f.ytd.netFlow), s(f.ytd.interestPaid), s(f.ytd.interestDue)])
      .toEqual(["150000.00", "0.00", "150000.00", "1000.00", "4483.87"]);
  });

  test("a client paid in full has no alert (control: the alert list is not just everyone)", () => {
    const paid: ClientBook = {
      ...B,
      ledger: [...B.ledger,
        e("interest_payout", "258.06", "2026-11-02", { interest_month: "2026-10-01" }),
        e("interest_payout", "500.00", "2026-12-02", { interest_month: "2026-11-01" })],
    };
    const g = fundSummary([A, paid], "2026-12-15", "month");
    expect(g.payables.map((p) => p.name)).toEqual(["FAKE Client A"]);
    expect(s(g.payable)).toBe("2000.00");
  });
});

describe("over- and under-payments", () => {
  test("an overpaid month offsets a short one: the client owes the net; an overpaid client is not listed", () => {
    // A: Sep paid 1,000 (exact). Oct paid 1,050 (50 over), Nov paid 980 (20 short) → net −30: credit, no alert.
    const over: ClientBook = {
      ...A, id: "o", name: "FAKE Client O",
      ledger: [...A.ledger,
        e("interest_payout", "1050.00", "2026-11-02", { interest_month: "2026-10-01" }),
        e("interest_payout", "980.00", "2026-12-02", { interest_month: "2026-11-01" })],
    };
    // B owes Oct 258.06 + Nov 500, but paid 300 for Oct (41.94 over) → net 458.06, listed for Nov only.
    const short: ClientBook = { ...B, ledger: [...B.ledger, e("interest_payout", "300.00", "2026-11-02", { interest_month: "2026-10-01" })] };
    const f = fundSummary([over, short], "2026-12-15", "month");
    expect(f.payables.map((p) => [p.name, s(p.amount), p.months.map((m) => m.month)])).toEqual([["FAKE Client B", "458.06", ["2026-11"]]]);
    expect(s(f.payable)).toBe("458.06"); // the total equals the listed amounts
  });
});

describe("unmeasured stays unmeasured", () => {
  test("a client with capital but no rate: rate, run-rate, interest due and payable are null, not partial sums", () => {
    const C: ClientBook = { id: "c", name: "FAKE Client C", rates: [], ledger: [e("capital_in", "10000.00", "2026-11-01")] };
    const f = fundSummary([A, C], "2026-12-15", "month");
    expect(s(f.aum)).toBe("110000.00"); // capital is still known
    expect(f.weightedMonthlyRate).toBeNull();
    expect(f.annualInterestRunRate).toBeNull();
    expect(f.months.find((m) => m.month === "2026-11")!.interestDue).toBeNull();
    expect(f.months.find((m) => m.month === "2026-10")!.interestDue!.toFixed(2)).toBe("1000.00"); // C had no capital yet
    expect(f.payable).toBeNull();
    expect(f.payables[0]).toMatchObject({ name: "FAKE Client C", amount: null }); // unknown amounts listed first
  });

  test("no entries at all: zero AUM, no months, no alerts", () => {
    const f = fundSummary([{ id: "z", name: "FAKE Empty", rates: onePct, ledger: [] }], "2026-12-15", "actual_365");
    expect(s(f.aum)).toBe("0.00");
    expect(f.months).toEqual([]);
    expect(f.payables).toEqual([]);
    expect(f.weightedMonthlyRate).toBeNull();
  });
});

describe("range and reversals", () => {
  test("only the last N months are charted", () => {
    const f = fundSummary([A], "2027-12-15", "month", 3);
    expect(f.months.map((m) => m.month)).toEqual(["2027-10", "2027-11", "2027-12"]);
  });

  test("a reversed deposit counts nowhere", () => {
    const dep = e("capital_in", "20000.00", "2026-11-10", { reversed_by_id: "fake-rev" });
    const rev = e("reversal", "20000.00", "2026-11-12", { id: "fake-rev", reverses_id: dep.id });
    const f = fundSummary([{ ...B, ledger: [...B.ledger, dep, rev] }], "2026-12-15", "month");
    expect(s(f.aum)).toBe("50000.00");
    expect(s(f.months.find((m) => m.month === "2026-11")!.capitalIn)).toBe("0.00");
  });
});

describe("closed accounts", () => {
  test("a closed account raises no payable alert; an open one with the same figures does (control)", () => {
    const rows = [e("capital_in", "100000.00", "2026-10-01")];
    const open = fundSummary([{ id: "fake-open", name: "FAKE Open", ledger: rows, rates: onePct }], "2026-12-15", "month");
    expect(open.payables).toHaveLength(1);
    const shut = fundSummary([{ id: "fake-closed", name: "FAKE Closed", ledger: rows, rates: onePct, closed: true }], "2026-12-15", "month");
    expect(shut.payables).toHaveLength(0);
    expect(s(shut.payable)).toBe("0.00");
  });
});
