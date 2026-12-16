// The client's view of an edit: only the corrected entry; the original and the correction are not listed.
import { describe, expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { LedgerTable } from "@/components/ledger-table";
import type { LedgerViewRow } from "@/lib/data";

const row = (o: Partial<LedgerViewRow>): LedgerViewRow => ({
  id: "x", client_id: "c", entry_type: "capital_in", amount: "0.00", currency: "USD", value_date: "2026-12-01", interest_month: null,
  description: null, reverses_id: null, reversed_by_id: null, created_at: "2026-12-01T00:00:00Z", effective_type: "capital_in", ...o,
} as LedgerViewRow);

// FAKE rows: a 10,000 deposit edited into a 4,000 withdrawal; a 500 deposit removed (cancelled, no replacement).
const rows = [
  row({ id: "orig", amount: "10000.00", value_date: "2026-12-16", reversed_by_id: "rev", created_at: "2026-12-16T08:00:00Z" }),
  row({ id: "rev", entry_type: "reversal", amount: "10000.00", value_date: "2026-12-17", reverses_id: "orig", description: "Correction: replaced by an edited entry", created_at: "2026-12-17T09:00:00Z" }),
  row({ id: "new", entry_type: "capital_out", effective_type: "capital_out", amount: "4000.00", value_date: "2026-12-14", created_at: "2026-12-17T09:00:00Z" }),
  row({ id: "gone", amount: "500.00", value_date: "2026-12-02", reversed_by_id: "rev2" }),
  row({ id: "rev2", entry_type: "reversal", amount: "500.00", value_date: "2026-12-03", reverses_id: "gone", created_at: "2026-12-03T00:00:00Z" }),
];
const html = (clientView: boolean) => renderToStaticMarkup(createElement(LedgerTable, { rows, clientView }));

describe("an edit on the client's page", () => {
  test("client: only the corrected entry, with no note about the edit; no original, no correction, no removed entry", () => {
    const h = html(true);
    expect(h).not.toContain("Corrected");
    expect(h).not.toContain("10,000.00");
    expect(h).toContain("4,000.00");
    expect(h).not.toContain("line-through");
    expect(h).not.toContain("Cancels the");
    expect(h).not.toContain("500.00");
  });
  test("control: staff see the full trail", () => {
    const h = html(false);
    expect(h).toContain("line-through");
    expect(h).toContain("Cancels the deposit of 10,000.00");
    expect(h).toContain("500.00");
  });
});

describe("bank statement: debit, credit and balance", () => {
  test("deposit credit, withdrawal debit, interest accrued credit, interest paid out debit; balance = capital + unpaid interest", async () => {
    const { runningBalance, effect, accruedLines, interestSoFar } = await import("@/components/ledger-table");
    const { interestSchedule } = await import("@/lib/interest");
    const r = [
      row({ id: "a", amount: "15000.00", value_date: "2026-11-01" }),
      row({ id: "c", entry_type: "capital_out", effective_type: "capital_out", amount: "3000.00", value_date: "2026-11-16" }),
      row({ id: "p", entry_type: "interest_payout", effective_type: "interest_payout", amount: "100.00", value_date: "2026-12-02", interest_month: "2026-11-01" }),
    ];
    const rates = [{ monthly_rate: "0.01", annual_rate: null, effective_from: "2026-12-01" }]; // dated later: still covers November
    const acc = interestSchedule(r, rates, "2026-12-10", "month");
    const lines = accruedLines(acc, "c", "USD");
    // November: 15,000 × 1% × 15/30 + 12,000 × 1% × 15/30 = 75 + 60 = 135.00, added on 30 Nov.
    // December is not finished: no line (interest is added at the month end); 12,000 × 1% × 10/31 = 38.71 so far.
    expect(lines.map((l) => [l.value_date, l.amount])).toEqual([["2026-11-30", "135.00"]]);
    const soFar = interestSoFar(acc)!;
    expect([soFar.month, soFar.to, soFar.amount!.toFixed(2)]).toEqual(["2026-12", "2026-12-10", "38.71"]);
    const bal = runningBalance([...r, ...lines]);
    expect(bal.get("accrued-2026-11")!.toFixed(2)).toBe("12135.00");
    expect(bal.get("p")!.toFixed(2)).toBe("12035.00"); // 35.00 of November's interest not yet paid out
    expect(bal.has("accrued-2026-12")).toBe(false);
    expect(effect(r[2]).toFixed(2)).toBe("-100.00");
    // A correction undoes its original: cancelling a deposit is a debit; cancelling a payout a credit.
    expect(effect(row({ entry_type: "reversal", effective_type: "capital_in", amount: "100.00" })).toFixed(2)).toBe("-100.00");
    expect(effect(row({ entry_type: "reversal", effective_type: "interest_payout", amount: "100.00" })).toFixed(2)).toBe("100.00");
    const h = renderToStaticMarkup(createElement(LedgerTable, { rows: r, accrued: acc, clientView: true }));
    expect(h).toContain("Interest accrued");
    expect(h).toContain("12,035.00"); // the last balance
    expect(h).not.toContain("12,073.71");
    expect(h).toContain("Interest for Dec 2026 so far");
    expect(h).toContain("38.71");
  });

  test("no rate at all → interest accrued not measured and later balances are —, never a partial sum", async () => {
    const { runningBalance, accruedLines } = await import("@/components/ledger-table");
    const { interestSchedule } = await import("@/lib/interest");
    const r = [row({ id: "a", amount: "15000.00", value_date: "2026-11-01" })];
    const lines = accruedLines(interestSchedule(r, [], "2026-12-10", "month"), "c", "USD");
    const bal = runningBalance([...r, ...lines]);
    expect(bal.get("a")!.toFixed(2)).toBe("15000.00"); // control: measured before
    expect(bal.get("accrued-2026-11")).toBeNull();
    expect(bal.has("accrued-2026-12")).toBe(false); // December not finished: no line
  });
});

describe("breakdown: Rate column", () => {
  test("shows the rate on the admin's basis; a rate change starts a new line; hidden when not asked for (control)", async () => {
    const { ReturnBreakdown } = await import("@/components/breakdown");
    const { interestSchedule } = await import("@/lib/interest");
    const { monthlyReturns } = await import("@/lib/returns");
    const r = [row({ id: "a", amount: "36500.00", value_date: "2026-11-01" })];
    // 12% p.a. from 1 Nov, 24% p.a. from 16 Nov (FAKE)
    const rates = [
      { monthly_rate: null, annual_rate: "0.12", effective_from: "2026-11-01" },
      { monthly_rate: null, annual_rate: "0.24", effective_from: "2026-11-16" },
    ];
    const acc = interestSchedule(r, rates, "2026-12-10", "actual_365").find((m) => m.month === "2026-11")!;
    const m = monthlyReturns(r, "2026-12-10").find((x) => x.month === "2026-11")!;
    const withRate = renderToStaticMarkup(createElement(ReturnBreakdown, { m, acc, rate: { dayCount: "actual_365", basis: "annual" } }));
    expect(withRate).toContain(">Rate<");
    expect(withRate).toContain("12.00% p.a.");
    expect(withRate).toContain("24.00% p.a.");
    // 36,500 × 12% × 15 ÷ 365 = 180.00; 36,500 × 24% × 15 ÷ 365 = 360.00: two lines
    expect(withRate).toContain("180.00");
    expect(withRate).toContain("360.00");
    const monthly = renderToStaticMarkup(createElement(ReturnBreakdown, { m, acc, rate: { dayCount: "actual_365", basis: "monthly" } }));
    expect(monthly).toContain("1.00% p.m.");
    const hidden = renderToStaticMarkup(createElement(ReturnBreakdown, { m, acc }));
    expect(hidden).not.toContain(">Rate<");
    expect(hidden).not.toContain("% p.a.");
    expect(hidden).toContain("540.00"); // merged into one line at one balance: 180 + 360
  });
});
