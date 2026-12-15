import { formatDate, formatMonth } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { MonthInterest } from "@/lib/interest";

/** Month-by-month interest due / paid / outstanding. Shown to staff and to the client (own only). */
export function InterestTable({ schedule, currency, today }: { schedule: MonthInterest[]; currency: string; today: string }) {
  if (schedule.length === 0) return <p className="text-sm text-slate-500">No capital yet.</p>;
  return (
    <>
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-2 font-medium">Month</th>
              <th className="px-2 py-2 text-right font-medium">Due</th>
              <th className="px-2 py-2 text-right font-medium">Paid</th>
              <th className="px-2 py-2 text-right font-medium">Outstanding</th>
              <th className="px-2 py-2 font-medium">Note</th>
            </tr>
          </thead>
          <tbody>
            {schedule.map((m) => (
              <tr key={m.month} className="border-b border-slate-100 last:border-0">
                <td className="whitespace-nowrap py-2 pr-2">{formatMonth(m.month)}</td>
                <td className="num whitespace-nowrap px-2 py-2 text-right">{formatMoney(m.due, currency)}</td>
                <td className="num whitespace-nowrap px-2 py-2 text-right">{formatMoney(m.paid, currency)}</td>
                <td className={`num whitespace-nowrap px-2 py-2 text-right ${!m.partial && m.outstanding?.gt(0) ? "font-medium text-amber-700" : ""}`}>
                  {m.partial ? <span className="text-slate-400">Not due yet</span> : formatMoney(m.outstanding, currency)}
                </td>
                <td className="px-2 py-2 text-xs text-slate-500">
                  {m.partial ? `Month to date (${m.daysCounted} days, to ${formatDate(today)})` : m.note ?? ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Interest due = for each day, capital balance × monthly rate ÷ days in the month, added up and rounded to the cent.
        A full month at a steady balance gives exactly the monthly rate. No interest accrues on a zero or negative balance.
      </p>
    </>
  );
}
