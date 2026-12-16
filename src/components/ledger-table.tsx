import { formatDate, formatMonth } from "@/lib/dates";
import { D, formatAmount, formatMoney, sharedCurrency, type Dec } from "@/lib/money";
import type { LedgerViewRow } from "@/lib/data";
import type { MonthInterest } from "@/lib/interest";
import { ENTRY_LABEL, MoneyTh } from "./ui";
import { effect } from "@/lib/statement";

// What a line does to the balance: shared with the PDF and CSV statements (src/lib/statement.ts).
export { effect };

/**
 * Balance after each line, in date order (value date, then the time it was recorded). A line whose amount is not
 * measured (interest accrued with no rate) makes every later balance "—" (null), never a partial sum.
 */
export function runningBalance(rows: StatementRow[]): Map<string, Dec | null> {
  const sorted = [...rows].sort((x, y) => (x.value_date + x.created_at).localeCompare(y.value_date + y.created_at));
  const out = new Map<string, Dec | null>();
  let bal: Dec | null = new D(0);
  for (const r of sorted) {
    bal = bal && r.amount !== null ? bal.plus(effect({ ...r, amount: r.amount })) : null;
    out.set(r.id, bal);
  }
  return out;
}

/** A ledger entry, or a month's interest accrued (worked out, not stored: amount null when it cannot be measured). */
export type StatementRow = Omit<LedgerViewRow, "amount" | "entry_type"> & {
  entry_type: LedgerViewRow["entry_type"] | "interest_accrued";
  amount: string | null;
  synthetic?: boolean;
};

/**
 * One "Interest accrued" line per FINISHED month with a balance, dated the month end: interest is added at the end of
 * each month (owner's decision, 16 Dec 2026). The month in progress has no line; see `interestSoFar`.
 */
export function accruedLines(accrued: MonthInterest[], clientId: string, currency: string): StatementRow[] {
  return accrued
    .filter((m) => m.steps.length > 0 && !m.partial)
    .map((m) => {
      const day = monthEndOf(m.month);
      return {
        id: `accrued-${m.month}`, client_id: clientId, entry_type: "interest_accrued", effective_type: "interest_accrued",
        amount: m.due ? m.due.toFixed(2) : null, currency, value_date: day, interest_month: `${m.month}-01`,
        description: null, reverses_id: null, reversed_by_id: null,
        created_at: `${day}T00:00:00Z`, // before any entry recorded that day: interest is credited, then paid out
        synthetic: true,
      };
    });
}

/** The month in progress: interest earned so far, added to the balance at the month end. null = none. */
export function interestSoFar(accrued: MonthInterest[]): { month: string; to: string; amount: Dec | null } | null {
  const m = accrued.find((x) => x.partial && x.steps.length > 0);
  return m ? { month: m.month, to: m.steps[m.steps.length - 1].to, amount: m.due } : null;
}
const monthEndOf = (month: string) => {
  const [y, mo] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, "0")}`;
};

const TONE: Record<string, string> = {
  capital_in: "border-emerald-700/30 text-emerald-700",
  capital_out: "border-amber-700/40 text-amber-800",
  interest_payout: "border-indigo-700/30 text-indigo-700",
  reversal: "border-slate-300 text-slate-500",
  interest_accrued: "border-sky-700/30 text-sky-800",
};

/**
 * clientView (the client's own page): show only entries that count, with no trace of edits: an edited entry shows
 * as its corrected version only; cancelled entries and corrections are left out (owner's decision, 16 Dec 2026).
 * Staff pages and statements show the full trail (original struck through, the correction, the new entry).
 */
export function LedgerTable({ rows: entries, accrued, action, clientView = false }: {
  rows: LedgerViewRow[]; accrued?: MonthInterest[]; action?: (row: LedgerViewRow) => React.ReactNode; clientView?: boolean;
}) {
  const shown: StatementRow[] = clientView ? entries.filter((r) => r.entry_type !== "reversal" && !r.reversed_by_id) : entries;
  const lines = accrued && entries[0] ? accruedLines(accrued, entries[0].client_id, entries[0].currency) : [];
  // Newest first, like the ledger: by value date, then the time recorded.
  const all = [...shown, ...lines].sort((x, y) => (y.value_date + y.created_at).localeCompare(x.value_date + x.created_at));
  const rows = all;
  const soFar = accrued ? interestSoFar(accrued) : null;
  if (rows.length === 0) return <p className="text-sm text-slate-500">No entries yet.</p>;
  const byId = new Map(rows.map((r) => [r.id, r]));
  // Currency goes in the heading when every row shares it; otherwise each amount carries its own code.
  const cur = sharedCurrency(rows.map((r) => r.currency));
  const money = (v: Dec | string | null) => (v === null ? "—" : cur ? formatAmount(v) : formatMoney(v, rows[0].currency));
  const eff = (r: StatementRow) => (r.amount === null ? null : effect({ ...r, amount: r.amount }));
  const balanceAfter = runningBalance(rows);
  // One line of plain text per entry, parts separated by " · ".
  const details = (r: StatementRow) => {
    if (r.entry_type === "interest_accrued") {
      return r.amount === null
        ? `Interest for ${formatMonth(r.interest_month)}: not calculated (no interest rate set)`
        : `Interest for ${formatMonth(r.interest_month)}`;
    }
    const original = r.reverses_id ? byId.get(r.reverses_id) : undefined;
    const parts: string[] = [];
    if (r.entry_type === "interest_payout") {
      parts.push(`Interest for ${formatMonth(r.interest_month)} paid out`);
    }
    if (r.entry_type === "reversal") {
      parts.push(`Cancels the ${ENTRY_LABEL[r.effective_type]?.toLowerCase()} of ${money(r.amount)} on ${formatDate(original?.value_date)}`);
    }
    if (r.reversed_by_id) parts.push("Cancelled (edited or removed)");
    // The automatic note on an edit's correction repeats the line above; show only notes someone typed.
    if (r.description && !r.description.startsWith("Correction: replaced by an edited entry")) parts.push(r.description);
    return parts.join(" · ");
  };
  return (
    <>
    {/* Phones: one block per entry, amount always visible. */}
    <ul className="divide-y divide-slate-100 sm:hidden">
      {rows.map((r) => (
        <li key={r.id} className="py-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className={`inline-block border px-1.5 py-0.5 label ${TONE[r.entry_type]}`}>{ENTRY_LABEL[r.entry_type]}</span>
            <span className={`num whitespace-nowrap font-medium ${r.reversed_by_id ? "text-slate-400 line-through" : ""}`}>
              {(() => { const e = eff(r); return e === null ? "—" : e.isZero() ? "" : `${e.gt(0) ? "+" : "−"}${money(e.abs())}`; })()}
            </span>
          </div>
          <div className="mt-1 flex justify-between text-sm text-slate-600">
            <span>{formatDate(r.value_date)}</span>
            <span className="num">Balance {money(balanceAfter.get(r.id) ?? null)}</span>
          </div>
          <div className="text-sm text-slate-600">{details(r)}</div>
          {action && !r.synthetic && <div className="mt-1">{action(r as LedgerViewRow)}</div>}
        </li>
      ))}
    </ul>
    <div className="hidden overflow-x-auto sm:block">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left label text-slate-500">
            <th className="py-2 pr-2">Date</th>
            <th className="px-2 py-2">Type</th>
            <th className="w-full px-2 py-2">Details</th>
            <MoneyTh currency={cur}>Debit</MoneyTh>
            <MoneyTh currency={cur}>Credit</MoneyTh>
            <MoneyTh currency={cur}>Balance</MoneyTh>
            {action && <th className="px-2 py-2" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const reversed = !!r.reversed_by_id;
            return (
              <tr key={r.id} className="border-b border-slate-100 last:border-0">
                <td className="whitespace-nowrap py-2 pr-2">{formatDate(r.value_date)}</td>
                <td className="px-2 py-2">
                  <span className={`inline-block whitespace-nowrap border px-1.5 py-0.5 label ${TONE[r.entry_type]}`}>
                    {ENTRY_LABEL[r.entry_type]}
                  </span>
                </td>
                <td className="px-2 py-2 text-slate-600">{details(r)}</td>
                <td className={`num whitespace-nowrap px-2 py-2 text-right ${reversed ? "text-slate-400 line-through" : ""}`}>
                  {eff(r)?.lt(0) ? money(eff(r)!.abs()) : ""}
                </td>
                <td className={`num whitespace-nowrap px-2 py-2 text-right ${reversed ? "text-slate-400 line-through" : ""}`}>
                  {r.amount === null ? "—" : eff(r)?.gt(0) ? money(eff(r)!) : ""}
                </td>
                <td className="num whitespace-nowrap px-2 py-2 text-right font-medium">{money(balanceAfter.get(r.id) ?? null)}</td>
                {action && <td className="px-2 py-2 text-right">{r.synthetic ? null : action(r as LedgerViewRow)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    {soFar && (
      <p className="mt-3 text-xs text-slate-500">
        Interest for {formatMonth(`${soFar.month}-01`)} so far: <span className="num">{money(soFar.amount)}</span> (to {formatDate(soFar.to)}).
        It is added to the balance at the end of the month.
      </p>
    )}
    </>
  );
}
