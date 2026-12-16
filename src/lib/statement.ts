// The figures of a statement for a chosen period. Pure, so it is unit-tested; the PDF and CSV only lay it out.
//
// - Every entry with a value date in the period is listed, corrections included, so the statement matches the ledger.
// - Capital balance runs entry by entry: capital in adds, a withdrawal subtracts, a correction undoes its original
//   on the correction's own date. Interest payouts never change it.
// - Opening balance = the balance at the end of the day before the period; closing = at the end of its last day.
// - Interest paid in the period = payouts with a value date in the period (net of corrections).
// - The return uses payouts FOR the months of the period (see returns.ts), on the average daily capital.
import { D, type Dec } from "./money";
import type { LedgerRow } from "./interest";
import { periodReturn, type PeriodReturn } from "./returns";

export type StatementRow = LedgerRow & { description: string | null; effective_type: string };

export type StatementLine = {
  row: StatementRow;
  capitalEffect: Dec; // + paid in, − withdrawn, 0 for payouts; a correction undoes its original
  interestEffect: Dec; // + payout, − a cancelled payout
  balanceAfter: Dec;
};

export type Statement = {
  from: string;
  to: string;
  opening: Dec;
  paidIn: Dec;
  withdrawn: Dec;
  closing: Dec;
  interestPaid: Dec;
  lines: StatementLine[]; // by value date, oldest first
  ret: PeriodReturn;
};

function effects(r: StatementRow): { capital: Dec; interest: Dec } {
  const sign = r.entry_type === "reversal" ? -1 : 1;
  const amt = new D(r.amount).times(sign);
  if (r.effective_type === "capital_in") return { capital: amt, interest: new D(0) };
  if (r.effective_type === "capital_out") return { capital: amt.negated(), interest: new D(0) };
  if (r.effective_type === "interest_payout") return { capital: new D(0), interest: amt };
  return { capital: new D(0), interest: new D(0) };
}

/** `rows` in any order; ties on the same value date keep their given order (pass them oldest-recorded first). */
export function buildStatement(rows: StatementRow[], from: string, to: string): Statement {
  const sorted = rows.map((r, i) => ({ r, i })).sort((a, b) => (a.r.value_date < b.r.value_date ? -1 : a.r.value_date > b.r.value_date ? 1 : a.i - b.i));
  let bal = new D(0);
  for (const { r } of sorted) if (r.value_date < from) bal = bal.plus(effects(r).capital);
  const opening = bal;
  let paidIn = new D(0);
  let withdrawn = new D(0);
  let interestPaid = new D(0);
  const lines: StatementLine[] = [];
  for (const { r } of sorted) {
    if (r.value_date < from || r.value_date > to) continue;
    const { capital, interest } = effects(r);
    bal = bal.plus(capital);
    if (r.effective_type === "capital_in") paidIn = paidIn.plus(capital);
    if (r.effective_type === "capital_out") withdrawn = withdrawn.minus(capital);
    interestPaid = interestPaid.plus(interest);
    lines.push({ row: r, capitalEffect: capital, interestEffect: interest, balanceAfter: bal });
  }
  return { from, to, opening, paidIn, withdrawn, closing: bal, interestPaid, lines, ret: periodReturn(rows, from, to) };
}
