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

describe("debit, credit and balance", () => {
  test("deposits are credits, withdrawals debits, interest paid out changes nothing; balance runs in date order", async () => {
    const { runningBalance, effect } = await import("@/components/ledger-table");
    const r = [
      row({ id: "a", amount: "15000.00", value_date: "2026-12-01" }),
      row({ id: "b", amount: "10000.00", value_date: "2026-12-10" }),
      row({ id: "c", entry_type: "capital_out", effective_type: "capital_out", amount: "4000.00", value_date: "2026-12-14" }),
      row({ id: "d", entry_type: "interest_payout", effective_type: "interest_payout", amount: "250.00", value_date: "2026-12-15", interest_month: "2026-11-01" }),
    ];
    const bal = runningBalance(r);
    expect(["a", "b", "c", "d"].map((id) => bal.get(id)!.toFixed(2))).toEqual(["15000.00", "25000.00", "21000.00", "21000.00"]);
    expect(effect(r[2]).toFixed(2)).toBe("-4000.00");
    // A correction undoes its original: cancelling a deposit is a debit; cancelling a withdrawal a credit.
    expect(effect(row({ entry_type: "reversal", effective_type: "capital_in", amount: "100.00" })).toFixed(2)).toBe("-100.00");
    expect(effect(row({ entry_type: "reversal", effective_type: "capital_out", amount: "100.00" })).toFixed(2)).toBe("100.00");
    const h = renderToStaticMarkup(createElement(LedgerTable, { rows: r, clientView: true }));
    expect(h).toContain("Debit");
    expect(h).toContain("21,000.00");
    expect(h).toContain("Interest for Nov 2026 paid out: 250.00");
  });
});
