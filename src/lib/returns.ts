// Return based on interest actually PAID (owner's decision, 16 Dec 2026). This is what the client sees;
// the interest rate is a staff-only guide and is not used here at all.
//
//   average capital (period) = Σ over each day of the period: max(capital balance at end of day, 0) ÷ days
//   return for a month       = interest paid FOR that month ÷ average capital in that month
//   return p.a.              = return for the period × 365 ÷ days in the period        (simple, not compounded)
//
// - capital balance = capital in − capital out by value date; payouts never change it; cancelled entries
//   and their corrections are ignored.
// - A payout counts for the month it is entered for (its "interest for month"), whenever it was paid.
// - A finished month with no payout has no return yet ("—", not 0%). The current month is "in progress".
//   Likewise a period with no payout at all has no return figure.
// - Return to date runs from the first deposit to the end of the last FINISHED month, so a month whose
//   payout is not due yet does not drag the figure down.
import { D, type Dec } from "./money";
import { daysInMonth, monthsBetween } from "./dates";
import { liveEntries, type LedgerRow } from "./interest";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};
const monthEnd = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(daysInMonth(y, m)).padStart(2, "0")}`;
};

/** Sum of positive end-of-day capital balances over [from, to] (inclusive), and the number of days. */
export function capitalDays(rows: LedgerRow[], from: string, to: string): { sum: Dec; days: number } {
  const live = liveEntries(rows);
  const deltas = new Map<string, Dec>();
  let bal = new D(0);
  for (const e of live) {
    if (e.entry_type !== "capital_in" && e.entry_type !== "capital_out") continue;
    const signed = e.entry_type === "capital_in" ? new D(e.amount) : new D(e.amount).negated();
    if (e.value_date < from) bal = bal.plus(signed);
    else deltas.set(e.value_date, (deltas.get(e.value_date) ?? new D(0)).plus(signed));
  }
  let sum = new D(0);
  let days = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) {
    bal = bal.plus(deltas.get(day) ?? 0);
    if (bal.gt(0)) sum = sum.plus(bal);
    days++;
  }
  return { sum, days };
}

/** Interest paid for the months from `fromMonth` to `toMonth` (YYYY-MM, inclusive). */
export function paidForMonths(rows: LedgerRow[], fromMonth: string, toMonth: string): Dec {
  return liveEntries(rows)
    .filter((e) => e.entry_type === "interest_payout" && e.interest_month)
    .filter((e) => { const m = e.interest_month!.slice(0, 7); return m >= fromMonth && m <= toMonth; })
    .reduce((a, e) => a.plus(e.amount), new D(0));
}

export type MonthReturn = {
  month: string; // YYYY-MM
  days: number; // days counted (to the as-of date in the current month)
  averageCapital: Dec; // 2 dp
  paid: Dec;
  status: "paid" | "not_paid" | "in_progress" | "no_capital";
  monthReturn: Dec | null; // paid ÷ average capital; null unless status is "paid"
  annualised: Dec | null; // monthReturn × 365 ÷ days in the month
};

/** One row per month from the first deposit (or payout) to the as-of month, most recent first. */
export function monthlyReturns(rows: LedgerRow[], asOf: string): MonthReturn[] {
  const live = liveEntries(rows);
  const starts = [
    ...live.filter((e) => e.entry_type === "capital_in").map((e) => e.value_date),
    ...live.filter((e) => e.interest_month).map((e) => e.interest_month as string),
  ].filter((d) => d <= asOf).sort();
  if (!starts[0]) return [];
  return monthsBetween(starts[0], asOf).map((month): MonthReturn => {
    const end = monthEnd(month);
    const partial = asOf < end;
    const { sum, days } = capitalDays(rows, `${month}-01`, partial ? asOf : end);
    const avg = sum.dividedBy(days);
    const paid = paidForMonths(rows, month, month);
    const status = partial ? "in_progress" : avg.lte(0) ? "no_capital" : paid.gt(0) ? "paid" : "not_paid";
    const monthReturn = status === "paid" ? paid.dividedBy(avg) : null;
    return {
      month,
      days,
      averageCapital: avg.toDecimalPlaces(2, D.ROUND_HALF_UP),
      paid,
      status,
      monthReturn,
      annualised: monthReturn ? monthReturn.times(365).dividedBy(days) : null,
    };
  }).reverse();
}

export type PeriodReturn = {
  from: string;
  to: string;
  days: number;
  averageCapital: Dec; // 2 dp
  interestPaid: Dec; // payouts for the months from `from` to `to`
  periodReturn: Dec | null; // interestPaid ÷ average capital (not annualised)
  annualised: Dec | null; // × 365 ÷ days
};

/** Return over any period, e.g. a statement's dates. Payouts count by the month they are for. */
export function periodReturn(rows: LedgerRow[], from: string, to: string): PeriodReturn {
  const { sum, days } = capitalDays(rows, from, to);
  const avg = days > 0 ? sum.dividedBy(days) : new D(0);
  const paid = paidForMonths(rows, from.slice(0, 7), to.slice(0, 7));
  // Nothing paid yet: no figure ("—"), the same as an unpaid month, rather than 0%.
  const r = avg.gt(0) && paid.gt(0) ? paid.dividedBy(avg) : null;
  return {
    from, to, days,
    averageCapital: avg.toDecimalPlaces(2, D.ROUND_HALF_UP),
    interestPaid: paid,
    periodReturn: r,
    annualised: r ? r.times(365).dividedBy(days) : null,
  };
}

export type ReturnToDate = { since: string; through: string | null; result: PeriodReturn | null };

/** From the first deposit to the end of the last finished month. Null when there is no capital yet. */
export function returnToDate(rows: LedgerRow[], asOf: string): ReturnToDate | null {
  const since = liveEntries(rows).filter((e) => e.entry_type === "capital_in" && e.value_date <= asOf).map((e) => e.value_date).sort()[0];
  if (!since) return null;
  const month = asOf.slice(0, 7);
  const through = asOf === monthEnd(month) ? asOf : addDays(`${month}-01`, -1);
  if (through < since) return { since, through: null, result: null };
  return { since, through, result: periodReturn(rows, since, through) };
}
