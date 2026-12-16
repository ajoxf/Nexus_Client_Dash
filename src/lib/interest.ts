// Interest due, calculated for staff. Definition (daily-balance method), per the admin's day-count setting:
//
//   actual_365 (default):  due(month) = Σ over each day d:  balance_end_of_day(d) × annual_rate(d) ÷ 365
//   month:                 due(month) = Σ over each day d:  balance_end_of_day(d) × monthly_rate(d) ÷ days_in_month
//
// - annual_rate = the annual rate as entered, or a monthly rate × 12; monthly_rate = monthly as entered, or annual ÷ 12.
// - actual_365 always divides by 365, leap years included (Actual/365 Fixed). A 31-day month at 12% p.a. gives
//   1.0192% of the balance, a 30-day month 0.9863%, February 0.9205%. The month method gives exactly 1% every month.
//
// - balance = capital in − capital out, using entries with value date ≤ d.
//   Interest payouts never change the balance. Reversed entries and their reversals are ignored
//   entirely (a reversal means the original never happened).
// - monthly_rate(d) = the client's rate with the latest effective_from ≤ d. Days BEFORE the client's first rate use
//   that first rate (owner's decision, 16 Dec 2026: interest accrues from the first deposit, whatever date the rate
//   was entered with).
// - A whole month at a constant balance B and rate r gives exactly B × r.
// - Rounded once, half-up to the cent, at the end of the month's sum.
// - A zero or negative balance earns nothing that day (never negative interest).
// - If the client has no rate at all, a month with a balance is NOT measured (null → "—").
// - The current month is computed up to the as-of date and flagged as partial.
import { D, type Dec } from "./money";
import { daysInMonth, monthsBetween } from "./dates";

export type LedgerRow = {
  id: string;
  entry_type: "capital_in" | "capital_out" | "interest_payout" | "reversal";
  amount: string;
  value_date: string; // YYYY-MM-DD
  interest_month: string | null; // YYYY-MM-01 for payouts
  reverses_id: string | null;
  reversed_by_id: string | null;
};
/** A rate is stored per month or per annum (exactly one is set). Annual rates are simple: ÷ 12 per month. */
export type RateRow = { monthly_rate: string | null; annual_rate?: string | null; effective_from: string };

/** How a day's interest is counted. See the header. */
export type DayCount = "actual_365" | "month";
export const DAY_COUNT_LABEL: Record<DayCount, string> = {
  actual_365: "Actual days ÷ 365",
  month: "Monthly rate ÷ days in the month",
};

/** The annual rate a row stands for: the annual rate, or the monthly rate × 12 (simple, exact). */
export function annualRateOf(r: Pick<RateRow, "monthly_rate" | "annual_rate">): Dec {
  if (r.annual_rate !== null && r.annual_rate !== undefined) return new D(r.annual_rate);
  if (r.monthly_rate !== null && r.monthly_rate !== undefined) return new D(r.monthly_rate).times(12);
  throw new Error("rate row has no rate");
}

/** The monthly rate a row stands for: the monthly rate, or the annual rate ÷ 12 (exact, not rounded). */
export function monthlyRateOf(r: Pick<RateRow, "monthly_rate" | "annual_rate">): Dec {
  if (r.monthly_rate !== null && r.monthly_rate !== undefined) return new D(r.monthly_rate);
  if (r.annual_rate !== null && r.annual_rate !== undefined) return new D(r.annual_rate).dividedBy(12);
  throw new Error("rate row has no rate");
}

export type MonthInterest = {
  month: string; // YYYY-MM
  due: Dec | null; // null = cannot be computed
  paid: Dec;
  outstanding: Dec | null;
  partial: boolean; // true for the month containing the as-of date
  daysCounted: number;
  note: string | null;
  steps: InterestStep[]; // the breakdown: balance × rate × days
};

/** A run of days at the same balance and rate. rate = the annual rate (actual_365) or monthly rate (month); null = none set. */
export type InterestStep = { from: string; to: string; days: number; balance: Dec; rate: Dec | null; interest: Dec | null; change: Dec };
// change = deposits − withdrawals on the step's first day (0 = brought forward, or only the rate changed).

/** Entries that count: not reversed, and not reversals themselves. */
export function liveEntries(rows: LedgerRow[]): LedgerRow[] {
  return rows.filter((r) => r.entry_type !== "reversal" && !r.reversed_by_id);
}

function rateRowOn(rates: RateRow[], day: string): RateRow | null {
  let best: RateRow | null = null;
  let first: RateRow | null = null;
  for (const r of rates) {
    if (r.effective_from <= day && (!best || r.effective_from > best.effective_from)) best = r;
    if (!first || r.effective_from < first.effective_from) first = r;
  }
  return best ?? first; // before the first rate's date: the first rate applies
}

/** The fraction of the balance earned on one day, or null if no rate is in force. */
function dailyFactor(rates: RateRow[], day: string, dim: number, dayCount: DayCount): Dec | null {
  const r = rateRowOn(rates, day);
  if (!r) return null;
  return dayCount === "actual_365" ? annualRateOf(r).dividedBy(365) : monthlyRateOf(r).dividedBy(dim);
}

function balanceAt(live: LedgerRow[], day: string): Dec {
  let b = new D(0);
  for (const e of live) {
    if (e.value_date > day) continue;
    if (e.entry_type === "capital_in") b = b.plus(e.amount);
    else if (e.entry_type === "capital_out") b = b.minus(e.amount);
  }
  return b;
}

export function interestForMonth(rows: LedgerRow[], rates: RateRow[], month: string, asOf: string, dayCount: DayCount): MonthInterest {
  const live = liveEntries(rows);
  const [y, m] = month.split("-").map(Number);
  const dim = daysInMonth(y, m);
  const monthEnd = `${month}-${String(dim).padStart(2, "0")}`;
  const lastDay = asOf < monthEnd ? asOf : monthEnd;
  const partial = asOf < monthEnd;

  let sum = new D(0);
  let days = 0;
  let missingRate = false;
  const steps: InterestStep[] = [];
  let prevBal = balanceAt(live, `${month}-00`); // end of the previous month ("-00" sorts before "-01")
  for (let d = 1; d <= dim; d++) {
    const day = `${month}-${String(d).padStart(2, "0")}`;
    if (day > lastDay) break;
    days++;
    const bal = balanceAt(live, day);
    const change = bal.minus(prevBal);
    prevBal = bal;
    if (bal.lte(0)) continue; // no interest on a zero or negative balance
    const factor = dailyFactor(rates, day, dim, dayCount);
    const rr = rateRowOn(rates, day);
    const rate = rr ? (dayCount === "actual_365" ? annualRateOf(rr) : monthlyRateOf(rr)) : null;
    const add = factor ? bal.times(factor) : null;
    const last = steps[steps.length - 1];
    const sameRate = last && (last.rate === null ? rate === null : rate !== null && last.rate.eq(rate));
    if (last && sameRate && last.balance.eq(bal) && Number(last.to.slice(8)) === d - 1) {
      last.to = day;
      last.days++;
      last.interest = last.interest && add ? last.interest.plus(add) : null;
    } else steps.push({ from: day, to: day, days: 1, balance: bal, rate, interest: add, change });
    if (!factor) {
      missingRate = true;
      continue;
    }
    sum = sum.plus(bal.times(factor));
  }

  const paid = live
    .filter((e) => e.entry_type === "interest_payout" && e.interest_month?.slice(0, 7) === month)
    .reduce((a, e) => a.plus(e.amount), new D(0));

  const due = missingRate ? null : sum.toDecimalPlaces(2, D.ROUND_HALF_UP);
  return {
    month,
    due,
    paid,
    outstanding: due ? due.minus(paid) : null,
    partial,
    daysCounted: days,
    note: missingRate ? "No interest rate set for this client" : null,
    steps,
  };
}

/** One row per month from the first capital entry to the as-of month (most recent first). */
export function interestSchedule(rows: LedgerRow[], rates: RateRow[], asOf: string, dayCount: DayCount): MonthInterest[] {
  const live = liveEntries(rows);
  const capitalDates = live.filter((e) => e.entry_type === "capital_in").map((e) => e.value_date).sort();
  const payoutMonths = live.filter((e) => e.interest_month).map((e) => e.interest_month as string).sort();
  const first = [capitalDates[0], payoutMonths[0]].filter(Boolean).sort()[0];
  if (!first) return [];
  return monthsBetween(first, asOf)
    .map((mo) => interestForMonth(rows, rates, mo, asOf, dayCount))
    .reverse();
}
