import { Card, MoneyTh, NumTh, Stat, StatGrid } from "./ui";
import { ReturnBreakdown, type RateShown } from "./breakdown";
import { Fragment } from "react";
import { formatDate, formatMonth } from "@/lib/dates";
import { formatAmount, formatPercent } from "@/lib/money";
import type { MonthReturn, ReturnToDate } from "@/lib/returns";
import type { MonthInterest } from "@/lib/interest";

const days = (n: number) => `${n.toLocaleString("en-US")} day${n === 1 ? "" : "s"}`;

/** The first day of the month after the one `iso` falls in: when a first month's return can be shown. */
function nextMonthStart(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

/**
 * Returns from interest actually received, in plain words. The same panel for the client and for staff.
 * Total return = everything received, as a % of the money invested, each deposit counted from the day it arrived
 * (cumulative, simple). Yearly return = the same as a rate per year.
 */
export function ReturnPanel({ r, currency, own }: { r: ReturnToDate | null; currency: string; own: boolean }) {
  const p = r?.result ?? null;
  const you = own ? "you" : "the client";
  return (
    <Card title={own ? "Your returns" : "Returns (as the client sees them)"} className="mt-8">
      {!r ? (
        <p className="text-sm text-slate-500">No money invested yet.</p>
      ) : !p ? (
        <p className="text-sm text-slate-500">
          Invested since {formatDate(r.since)}. Returns appear once the first full month is over, from {formatDate(nextMonthStart(r.since))}.
        </p>
      ) : (
        <>
          <p className="mb-3 text-sm text-slate-600">
            Since {formatDate(r.since)}, up to {formatDate(p.to)} ({days(p.days)}).
          </p>
          <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
            <Stat label={`Balance (${currency})`} value={formatAmount(p.closingBalance)} sub={`On ${formatDate(p.to)}`} />
            <Stat label={`Interest paid out (${currency})`} value={formatAmount(p.interestPaid)} sub={`For the months up to ${formatMonth(p.to)}`} />
            <Stat label="Total return" value={formatPercent(p.periodReturn)}
              sub={p.periodReturn ? "All interest so far, as a % of the money invested" : "No interest paid yet"} />
            <Stat emphasis label="Yearly return" value={formatPercent(p.annualised, "a year")} sub="The total return, as a rate per year" />
          </StatGrid>
          <p className="mt-3 text-xs text-slate-500">
            Each deposit counts from the day it arrived and each withdrawal from the day it left: for example, 10,000 from
            16 Dec and another 200,000 from 24 Dec counts as 10,000 × 8 days plus 210,000 × 8 days to 31 Dec. A withdrawal of 50,000 on 28 Dec would make it
            210,000 × 4 days plus 160,000 × 4 days. Total return adds up
            everything {you} received since the start; it is not compounded. Yearly return shows the same as a rate per year.
            A month is added once its interest is paid. See &ldquo;How it&rsquo;s worked out&rdquo; under each month below.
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
  no_capital: "No balance",
};

/** Month by month: balance, interest for the month, the return it gives, and how it is worked out. */
/** rate: show a Rate column in each breakdown (staff always; clients only when the admin shows rates to clients). */
export function ReturnsTable({ months, accrued, currency, today, own = true, rate }: { months: MonthReturn[]; accrued: MonthInterest[]; currency: string; today: string; own?: boolean; rate?: RateShown }) {
  const acc = new Map(accrued.map((a) => [a.month, a]));
  if (months.length === 0) return <p className="text-sm text-slate-500">No money invested yet.</p>;
  return (
    <>
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <table className="w-full text-sm sm:min-w-[820px]">
          <thead>
            <tr className="border-b border-slate-200 text-left label text-slate-500">
              <th className="py-2 pr-2">Month</th>
              <th className="hidden w-full px-2 py-2 sm:table-cell">Note</th>
              <MoneyTh currency={currency}>Balance at month end</MoneyTh>
              <MoneyTh currency={currency}>Interest accrued</MoneyTh>
              <MoneyTh currency={currency}>Interest paid out</MoneyTh>
              <MoneyTh currency={currency}>Interest balance</MoneyTh>
              <NumTh>Monthly return</NumTh>
              <NumTh className="pr-0">Yearly return</NumTh>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <Fragment key={m.month}>
              <tr>
                <td className="whitespace-nowrap py-2 pr-2">{formatMonth(m.month)}</td>
                <td className="hidden px-2 py-2 text-slate-500 sm:table-cell">
                  {m.status === "in_progress" ? `In progress (to ${formatDate(today)})` : STATUS[m.status]}
                </td>
                <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(m.closingBalance)}</td>
                <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(acc.get(m.month)?.due ?? null)}</td>
                <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(m.paid)}</td>
                <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(acc.get(m.month)?.outstanding ?? null)}</td>
                <td className="num whitespace-nowrap px-2 py-2 text-right">{formatPercent(m.monthReturn)}</td>
                <td className="num whitespace-nowrap py-2 pl-2 text-right font-medium">{formatPercent(m.annualised)}</td>
              </tr>
              <tr className="border-b border-slate-100 last:border-0">
                <td colSpan={8} className="pb-3">
                  <details>
                    <summary className="cursor-pointer text-xs text-slate-500 hover:text-slate-800">How it&rsquo;s worked out</summary>
                    <div className="mt-2"><ReturnBreakdown m={m} acc={acc.get(m.month)} own={own} rate={rate} /></div>
                  </details>
                </td>
              </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Interest accrued = interest earned for the month, day by day (updated daily). Interest paid out = what has actually
        been paid out for that month. Interest balance = accrued − paid out.{" "}
        Monthly return = interest for the month as a % of the money invested that month, each deposit counted from the day it arrived.
        Yearly return = the same, as a rate per year.
        &ldquo;—&rdquo; means there is no figure yet: the month is not paid or not over.
      </p>
    </>
  );
}
