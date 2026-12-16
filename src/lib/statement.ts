// The figures of a statement for a chosen period. Pure, so it is unit-tested; the PDF and CSV only lay it out.
//
// Bank-statement style, the same as the Transactions table on the pages (owner's decision, 16 Dec 2026):
// - Every entry with a value date in the period is listed, corrections included (staff statements show the full trail).
// - "Interest accrued" is one credit line per FINISHED month (worked out, not stored), added at the month end
//   (owner's decision, 16 Dec 2026). A month not finished by the period's end has no line: its interest so far is
//   given separately (`interestSoFar`) and is not in the balance. Interest paid out is a debit.
// - Balance = deposits − withdrawals + interest accrued − interest paid out (= capital + interest not yet paid out).
//   A correction undoes its original on the correction's own date.
// - A month whose interest cannot be measured (no rate) makes that line and every later balance "—" (null).
// - Opening balance = the balance at the end of the day before the period; closing = at the end of its last day.
// - The return uses payouts FOR the months of the period (see returns.ts).
import { D, formatAmount, type Dec } from "./money";
import { formatDate, formatMonth } from "./dates";
import type { LedgerRow, MonthInterest } from "./interest";
import { periodReturn, type PeriodReturn } from "./returns";

export type StatementRow = LedgerRow & { description: string | null; effective_type: string };

/** What a line does to the statement balance: deposit +, withdrawal −, interest accrued +, interest paid out −. */
export function effect(r: { entry_type: string; effective_type: string; amount: string }): Dec {
  const a = new D(r.amount);
  const sign: Record<string, number> = { capital_in: 1, capital_out: -1, interest_payout: -1, interest_accrued: 1 };
  if (r.entry_type === "reversal") return a.times(-(sign[r.effective_type] ?? 0));
  return a.times(sign[r.entry_type] ?? 0);
}

/** A finished month's interest accrued as a statement line, dated the month end. null = no line. */
export function accruedLine(m: MonthInterest): { month: string; date: string; amount: Dec | null } | null {
  if (m.steps.length === 0 || m.partial) return null;
  const [y, mo] = m.month.split("-").map(Number);
  return { month: m.month, date: `${m.month}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, "0")}`, amount: m.due };
}

export type StatementLine = {
  date: string;
  type: StatementRow["entry_type"] | "interest_accrued";
  row: StatementRow | null; // null for interest accrued (worked out, not a stored entry)
  month: string | null; // YYYY-MM: the month an accrual or payout is for
  debit: Dec | null; // set when the line lowers the balance
  credit: Dec | null; // set when it raises it
  unmeasured: boolean; // interest accrued that cannot be worked out: amount "—"
  balanceAfter: Dec | null; // null = "—"
};

export type Statement = {
  from: string;
  to: string;
  opening: Dec | null;
  paidIn: Dec;
  withdrawn: Dec;
  interestAccrued: Dec | null; // in the period; null if any month in it cannot be measured
  interestPaid: Dec; // paid out in the period (value date), net of corrections
  closing: Dec | null;
  capitalClosing: Dec; // deposits − withdrawals at the end of the period
  interestUnpaid: Dec | null; // closing − capital: interest added and not yet paid out
  interestSoFar: { month: string; to: string; amount: Dec | null } | null; // the unfinished month: not yet added
  lines: StatementLine[]; // by date, oldest first
  ret: PeriodReturn;
};

/**
 * `rows` in any order; ties on the same value date keep their given order (pass them oldest-recorded first).
 * `accrued` = interestSchedule(ledger, rates, to, dayCount): a month ending after `to` is unfinished (no line).
 * On a day with both, the interest accrued comes first (credited, then paid out), as on the pages.
 */
export function buildStatement(rows: StatementRow[], from: string, to: string, accrued: MonthInterest[]): Statement {
  type Item = { date: string; order: number; row: StatementRow | null; acc: ReturnType<typeof accruedLine> };
  const items: Item[] = [
    ...rows.map((r, i) => ({ date: r.value_date, order: i, row: r, acc: null })),
    ...accrued.map(accruedLine).filter((a) => a !== null && a.date <= to).map((a) => ({ date: a!.date, order: -1, row: null, acc: a })),
  ].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order));

  const zero = new D(0);
  let bal: Dec | null = zero;
  let capital = zero;
  let opening: Dec | null = zero;
  let paidIn = zero;
  let withdrawn = zero;
  let interestAccrued: Dec | null = zero;
  let interestPaid = zero;
  const lines: StatementLine[] = [];
  let started = false;
  for (const it of items) {
    if (it.date > to) continue;
    if (!started && it.date >= from) { opening = bal; started = true; }
    const amount = it.row ? new D(it.row.amount) : it.acc!.amount;
    const eff = it.row ? effect(it.row) : amount;
    bal = bal !== null && eff !== null ? bal.plus(eff) : null;
    const kind = it.row ? it.row.effective_type : "interest_accrued";
    if (kind === "capital_in" || kind === "capital_out") capital = capital.plus(eff!);
    if (it.date < from) continue;
    if (kind === "capital_in") paidIn = paidIn.plus(eff!);
    if (kind === "capital_out") withdrawn = withdrawn.minus(eff!);
    if (kind === "interest_payout") interestPaid = interestPaid.minus(eff!);
    if (kind === "interest_accrued") interestAccrued = interestAccrued !== null && eff !== null ? interestAccrued.plus(eff) : null;
    lines.push({
      date: it.date,
      type: it.row ? it.row.entry_type : "interest_accrued",
      row: it.row,
      month: it.row ? it.row.interest_month?.slice(0, 7) ?? null : it.acc!.month,
      debit: eff !== null && eff.isNegative() ? eff.abs() : null,
      credit: eff !== null && !eff.isNegative() ? eff : null,
      unmeasured: eff === null,
      balanceAfter: bal,
    });
  }
  if (!started) opening = bal;
  return {
    from, to, opening, paidIn, withdrawn, interestAccrued, interestPaid,
    closing: bal, capitalClosing: capital, interestUnpaid: bal === null ? null : bal.minus(capital),
    interestSoFar: (() => {
      const m = accrued.find((x) => x.partial && x.steps.length > 0);
      return m ? { month: m.month, to: m.steps[m.steps.length - 1].to, amount: m.due } : null;
    })(),
    lines, ret: periodReturn(rows, from, to),
  };
}

const LABEL: Record<string, string> = {
  capital_in: "Deposit", capital_out: "Withdrawal", interest_payout: "Interest paid", reversal: "Correction",
  interest_accrued: "Interest accrued",
};
export const statementLabel = (type: string) => LABEL[type] ?? type;

/** The Details text of a line, worded as on the pages. `rows` = the whole ledger, to name a correction's original. */
export function lineDetails(l: StatementLine, rows: StatementRow[]): string {
  if (l.type === "interest_accrued") {
    const month = formatMonth(`${l.month}-01`);
    if (l.unmeasured) return `Interest for ${month}: not calculated (no interest rate set)`;
    return `Interest for ${month}`;
  }
  const r = l.row!;
  const parts: string[] = [];
  if (r.entry_type === "interest_payout") parts.push(`Interest for ${formatMonth(r.interest_month)} paid out`);
  if (r.entry_type === "reversal") {
    const original = rows.find((x) => x.id === r.reverses_id);
    parts.push(`Cancels the ${statementLabel(r.effective_type).toLowerCase()} of ${formatAmount(r.amount)} on ${formatDate(original?.value_date)}`);
  }
  if (r.reversed_by_id) parts.push("Cancelled (edited or removed)");
  // The automatic note on an edit's correction repeats the line above; keep only notes someone typed.
  if (r.description && !r.description.startsWith("Correction: replaced by an edited entry")) parts.push(r.description);
  return parts.join(" · ");
}
