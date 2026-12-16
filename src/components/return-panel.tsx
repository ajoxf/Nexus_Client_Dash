import { Card, MoneyTh, Stat, StatGrid } from "./ui";
import { formatDate, formatMonth } from "@/lib/dates";
import { formatAmount, formatPercent } from "@/lib/money";
import type { MonthReturn, ReturnToDate } from "@/lib/returns";

const days = (n: number) => `${n.toLocaleString("en-US")} day${n === 1 ? "" : "s"}`;

/** Return to date from interest actually paid. The same panel for the client and for staff. */
export function ReturnPanel({ r, currency, own }: { r: ReturnToDate | null; currency: string; own: boolean }) {
  const p = r?.result ?? null;
  return (
    <Card title={own ? "Your return to date" : "Return to date (as the client sees it)"} className="mt-8">
      {!r ? (
        <p className="text-sm text-slate-500">No capital yet.</p>
      ) : !p ? (
        <p className="text-sm text-slate-500">
          Invested since {formatDate(r.since)}. The return is shown once the first month is complete.
        </p>
      ) : (
        <>
          <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Period" value={formatDate(r.since)} sub={`to ${formatDate(p.to)} · ${days(p.days)}`} />
            <Stat label={`Average capital (${currency})`} value={formatAmount(p.averageCapital)} sub="Daily average over the period" />
            <Stat label={`Interest paid (${currency})`} value={formatAmount(p.interestPaid)} sub={`For the months to ${formatMonth(p.to)}`} />
            <Stat emphasis label="Return" value={formatPercent(p.annualised, "p.a.")}
              sub={p.periodReturn ? `${formatPercent(p.periodReturn)} over ${days(p.days)}` : "No interest paid yet"} />
          </StatGrid>
          <p className="mt-3 text-xs text-slate-500">
            Return = interest paid ÷ average capital, then × 365 ÷ {days(p.days)} for a yearly figure. Simple, not compounded.
            Deposits and withdrawals count only for the days the money was held. The current month is left out until it is complete.
          </p>
        </>
      )}
    </Card>
  );
}

const STATUS: Record<MonthReturn["status"], string> = {
  paid: "",
  not_paid: "Not paid yet",
  in_progress: "In progress",
  no_capital: "No capital",
};

/** Month by month: average capital, interest paid for the month, and the return it gives. */
export function ReturnsTable({ months, currency, today }: { months: MonthReturn[]; currency: string; today: string }) {
  if (months.length === 0) return <p className="text-sm text-slate-500">No capital yet.</p>;
  return (
    <>
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <table className="w-full text-sm sm:min-w-[600px]">
          <thead>
            <tr className="border-b border-slate-200 text-left label text-slate-500">
              <th className="py-2 pr-2">Month</th>
              <th className="hidden w-full px-2 py-2 sm:table-cell">Note</th>
              <MoneyTh currency={currency}>Average capital</MoneyTh>
              <MoneyTh currency={currency}>Interest paid</MoneyTh>
              <th className="whitespace-nowrap px-2 py-2 text-right">Return<span className="block text-slate-400">month</span></th>
              <th className="whitespace-nowrap py-2 pl-2 text-right">Return<span className="block text-slate-400">p.a.</span></th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month} className="border-b border-slate-100 last:border-0">
                <td className="whitespace-nowrap py-2 pr-2">{formatMonth(m.month)}</td>
                <td className="hidden px-2 py-2 text-slate-500 sm:table-cell">
                  {m.status === "in_progress" ? `Month to date (${days(m.days)}, to ${formatDate(today)})` : STATUS[m.status]}
                </td>
                <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(m.averageCapital)}</td>
                <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(m.paid)}</td>
                <td className="num whitespace-nowrap px-2 py-2 text-right">{formatPercent(m.monthReturn)}</td>
                <td className="num whitespace-nowrap py-2 pl-2 text-right font-medium">{formatPercent(m.annualised)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Return for the month = interest paid for that month ÷ average daily capital in the month. Return p.a. = × 365 ÷ days in
        the month. &ldquo;—&rdquo; means there is no figure yet (the month is not paid or not finished).
      </p>
    </>
  );
}
