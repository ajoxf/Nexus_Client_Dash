import { formatDate, formatMonth } from "@/lib/dates";
import { D, formatAmount, formatMoney, sharedCurrency, type Dec } from "@/lib/money";
import type { LedgerViewRow } from "@/lib/data";
import { ENTRY_LABEL, MoneyTh } from "./ui";

/**
 * What an entry does to the capital balance: a deposit adds (credit), a withdrawal takes away (debit), a correction
 * undoes its original on its own date, an interest payout changes nothing (it is paid out).
 */
export function effect(r: Pick<LedgerViewRow, "entry_type" | "effective_type" | "amount">): Dec {
  const a = new D(r.amount);
  if (r.entry_type === "capital_in") return a;
  if (r.entry_type === "capital_out") return a.negated();
  if (r.entry_type === "reversal") return r.effective_type === "capital_in" ? a.negated() : r.effective_type === "capital_out" ? a : new D(0);
  return new D(0);
}

/** Balance after each entry, in date order (value date, then the time it was recorded). */
export function runningBalance(rows: LedgerViewRow[]): Map<string, Dec> {
  const sorted = [...rows].sort((x, y) => (x.value_date + x.created_at).localeCompare(y.value_date + y.created_at));
  const out = new Map<string, Dec>();
  let bal = new D(0);
  for (const r of sorted) {
    bal = bal.plus(effect(r));
    out.set(r.id, bal);
  }
  return out;
}

const TONE: Record<string, string> = {
  capital_in: "border-emerald-700/30 text-emerald-700",
  capital_out: "border-amber-700/40 text-amber-800",
  interest_payout: "border-indigo-700/30 text-indigo-700",
  reversal: "border-slate-300 text-slate-500",
};

/**
 * clientView (the client's own page): show only entries that count, with no trace of edits: an edited entry shows
 * as its corrected version only; cancelled entries and corrections are left out (owner's decision, 16 Dec 2026).
 * Staff pages and statements show the full trail (original struck through, the correction, the new entry).
 */
export function LedgerTable({ rows: all, action, clientView = false }: { rows: LedgerViewRow[]; action?: (row: LedgerViewRow) => React.ReactNode; clientView?: boolean }) {
  const rows = clientView ? all.filter((r) => r.entry_type !== "reversal" && !r.reversed_by_id) : all;
  if (rows.length === 0) return <p className="text-sm text-slate-500">No entries yet.</p>;
  const byId = new Map(rows.map((r) => [r.id, r]));
  // Currency goes in the heading when every row shares it; otherwise each amount carries its own code.
  const cur = sharedCurrency(rows.map((r) => r.currency));
  const money = (v: Dec | string) => (cur ? formatAmount(v) : formatMoney(v, rows[0].currency));
  const balanceAfter = runningBalance(rows);
  // One line of plain text per entry, parts separated by " · ".
  const details = (r: LedgerViewRow) => {
    const original = r.reverses_id ? byId.get(r.reverses_id) : undefined;
    const parts: string[] = [];
    if (r.entry_type === "interest_payout") {
      parts.push(`Interest for ${formatMonth(r.interest_month)} paid out: ${money(r.amount)}`);
    }
    if (r.entry_type === "reversal") {
      parts.push(`Cancels the ${ENTRY_LABEL[r.effective_type]?.toLowerCase()} of ${formatAmount(r.amount)} on ${formatDate(original?.value_date)}`);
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
              {effect(r).isZero() ? "" : `${effect(r).gt(0) ? "+" : "−"}${money(effect(r).abs())}`}
            </span>
          </div>
          <div className="mt-1 flex justify-between text-sm text-slate-600">
            <span>{formatDate(r.value_date)}</span>
            <span className="num">Balance {money(balanceAfter.get(r.id)!)}</span>
          </div>
          <div className="text-sm text-slate-600">{details(r)}</div>
          {action && <div className="mt-1">{action(r)}</div>}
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
                  {effect(r).lt(0) ? money(effect(r).abs()) : ""}
                </td>
                <td className={`num whitespace-nowrap px-2 py-2 text-right ${reversed ? "text-slate-400 line-through" : ""}`}>
                  {effect(r).gt(0) ? money(effect(r)) : ""}
                </td>
                <td className="num whitespace-nowrap px-2 py-2 text-right font-medium">{money(balanceAfter.get(r.id)!)}</td>
                {action && <td className="px-2 py-2 text-right">{action(r)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    </>
  );
}
