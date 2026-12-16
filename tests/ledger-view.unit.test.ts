// The client's view of an edit: the corrected entry with a note; the original and the correction are not listed.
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
  test("client: the corrected entry with what it replaced; no struck-through original, no correction, no removed entry", () => {
    const h = html(true);
    expect(h).toContain("Corrected 17 Dec 2026 (previously: deposit of 10,000.00 on 16 Dec 2026)");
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
