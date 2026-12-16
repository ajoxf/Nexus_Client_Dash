import { formatDate, formatMonth } from "@/lib/dates";
import { formatAmount, formatMoney, sharedCurrency } from "@/lib/money";
import type { LedgerViewRow } from "@/lib/data";
import { ENTRY_LABEL, MoneyTh } from "./ui";

const TONE: Record<string, string> = {
  capital_in: "border-emerald-700/30 text-emerald-700",
  capital_out: "border-amber-700/40 text-amber-800",
  interest_payout: "border-indigo-700/30 text-indigo-700",
  reversal: "border-slate-300 text-slate-500",
};

const EDIT_NOTE = "Correction: replaced by an edited entry"; // written by public.correct_entry

/**
 * clientView (the client's own page): show only entries that count. An entry that was edited shows as its corrected
 * version with a "Corrected" note saying what it replaced; an entry removed without a replacement is left out.
 * Staff pages and statements show the full trail (original struck through, the correction, the new entry).
 * An edit writes the correction and the new entry in one transaction, so they share created_at: that pairs them.
 */
export function LedgerTable({ rows: all, action, clientView = false }: { rows: LedgerViewRow[]; action?: (row: LedgerViewRow) => React.ReactNode; clientView?: boolean }) {
  const allById = new Map(all.map((r) => [r.id, r]));
  const editedFrom = new Map<string, { original: LedgerViewRow; on: string }>(); // new entry id → what it replaced, and when
  if (clientView) {
    for (const rev of all.filter((r) => r.entry_type === "reversal" && r.description === EDIT_NOTE)) {
      const replacement = all.find((r) => r.entry_type !== "reversal" && r.created_at === rev.created_at && r.id !== rev.id);
      const original = rev.reverses_id ? allById.get(rev.reverses_id) : undefined;
      if (replacement && original) editedFrom.set(replacement.id, { original, on: rev.value_date });
    }
  }
  const rows = clientView ? all.filter((r) => r.entry_type !== "reversal" && !r.reversed_by_id) : all;
  if (rows.length === 0) return <p className="text-sm text-slate-500">No entries yet.</p>;
  const byId = new Map(rows.map((r) => [r.id, r]));
  // Currency goes in the heading when every row shares it; otherwise each amount carries its own code.
  const cur = sharedCurrency(rows.map((r) => r.currency));
  // A correction undoes its original, so it carries the opposite sign: cancelling a 10,000 deposit shows −10,000.
  const sign = (r: LedgerViewRow) => (r.entry_type === "reversal" ? (r.effective_type === "capital_out" ? "+" : "−") : "");
  const amount = (r: LedgerViewRow) => sign(r) + (cur ? formatAmount(r.amount) : formatMoney(r.amount, r.currency));
  // One line of plain text per entry, parts separated by " · ".
  const details = (r: LedgerViewRow) => {
    const original = r.reverses_id ? byId.get(r.reverses_id) : undefined;
    const parts: string[] = [];
    if (r.entry_type === "interest_payout") parts.push(`For ${formatMonth(r.interest_month)}`);
    if (r.entry_type === "reversal") {
      parts.push(`Cancels the ${ENTRY_LABEL[r.effective_type]?.toLowerCase()} of ${formatAmount(r.amount)} on ${formatDate(original?.value_date)}`);
    }
    const was = editedFrom.get(r.id);
    if (was) {
      const o = was.original;
      parts.push(`Corrected ${formatDate(was.on)} (previously: ${ENTRY_LABEL[o.entry_type]?.toLowerCase()} of ${formatAmount(o.amount)} on ${formatDate(o.value_date)})`);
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
            <span className={`num whitespace-nowrap font-medium ${r.reversed_by_id ? "text-slate-400 line-through" : ""}`}>{cur ? `${cur} ` : ""}{sign(r)}{formatAmount(r.amount)}</span>
          </div>
          <div className="mt-1 text-sm text-slate-600">{formatDate(r.value_date)}</div>
          <div className="text-sm text-slate-600">{details(r)}</div>
          {action && <div className="mt-1">{action(r)}</div>}
        </li>
      ))}
    </ul>
    <div className="hidden overflow-x-auto sm:block">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left label text-slate-500">
            <th className="py-2 pr-2">Date</th>
            <th className="px-2 py-2">Type</th>
            <th className="w-full px-2 py-2">Details</th>
            <MoneyTh currency={cur}>Amount</MoneyTh>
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
                  {amount(r)}
                </td>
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
