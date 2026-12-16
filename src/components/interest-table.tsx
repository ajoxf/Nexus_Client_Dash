import { formatDate, formatMonth } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { MoneyTh } from "./ui";
import { InterestBreakdown } from "./breakdown";
import { Fragment } from "react";
import { daysInMonth } from "@/lib/dates";
import type { DayCount, MonthInterest } from "@/lib/interest";

/** Month-by-month interest due / paid / outstanding. Shown to staff and to the client (own only). */
export function InterestTable({ schedule, currency, today, dayCount }: { schedule: MonthInterest[]; currency: string; today: string; dayCount: DayCount }) {
  if (schedule.length === 0) return <p className="text-sm text-slate-500">No capital yet.</p>;
  return (
    <>
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <table className="w-full text-sm sm:min-w-[520px]">
          <thead>
            <tr className="border-b border-slate-200 text-left label text-slate-500">
              <th className="py-2 pr-2">Month</th>
              <th className="hidden w-full px-2 py-2 sm:table-cell">Note</th>
              <MoneyTh currency={currency}>Due</MoneyTh>
              <MoneyTh currency={currency}>Paid</MoneyTh>
              <MoneyTh currency={currency}>Outstanding</MoneyTh>
            </tr>
          </thead>
          <tbody>
            {schedule.map((m) => (
              <Fragment key={m.month}>
              <tr>
                <td className="whitespace-nowrap py-2 pr-2">{formatMonth(m.month)}</td>
                <td className="hidden px-2 py-2 text-slate-500 sm:table-cell">
                  {m.partial ? `Month to date (${m.daysCounted} days, to ${formatDate(today)})` : m.note ?? ""}
                </td>
                <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(m.due)}</td>
                <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(m.paid)}</td>
                <td className={`num whitespace-nowrap px-2 py-2 text-right ${!m.partial && m.outstanding?.gt(0) ? "font-medium text-amber-700" : ""}`}>
                  {m.partial ? <span className="text-slate-400">Not due yet</span> : formatAmount(m.outstanding)}
                </td>
              </tr>
              <tr className="border-b border-slate-100 last:border-0">
                <td colSpan={5} className="pb-3">
                  <details>
                    <summary className="cursor-pointer text-xs text-slate-500 hover:text-slate-800">How it&rsquo;s worked out</summary>
                    <div className="mt-2">
                      <InterestBreakdown steps={m.steps} dayCount={dayCount} daysInMonth={daysInMonth(...(m.month.split("-").map(Number) as [number, number]))} />
                    </div>
                  </details>
                </td>
              </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        {dayCount === "actual_365"
          ? "Interest due = balance × annual rate ÷ 365 × days, for each run of days at the same balance (a deposit counts from its own date), added up for the month and rounded to the cent. A 31-day month earns a little more than a 30-day month."
          : "Interest due = balance × monthly rate ÷ days in the month × days, for each run of days at the same balance (a deposit counts from its own date), added up and rounded to the cent. A full month at a steady balance gives exactly the monthly rate."}
        {" "}No interest accrues on a zero or negative balance.
      </p>
    </>
  );
}
