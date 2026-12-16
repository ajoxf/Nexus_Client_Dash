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
// - monthly_rate(d) = the client's rate with the latest effective_from ≤ d.
// - A whole month at a constant balance B and rate r gives exactly B × r.
// - Rounded once, half-up to the cent, at the end of the month's sum.
// - A zero or negative balance earns nothing that day (never negative interest).
// - If any day has a positive balance but no rate, the month's figure is NOT measured (null → "—").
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
};

/** Entries that count: not reversed, and not reversals themselves. */
export function liveEntries(rows: LedgerRow[]): LedgerRow[] {
  return rows.filter((r) => r.entry_type !== "reversal" && !r.reversed_by_id);
}

function rateRowOn(rates: RateRow[], day: string): RateRow | null {
  let best: RateRow | null = null;
  for (const r of rates) {
    if (r.effective_from <= day && (!best || r.effective_from > best.effective_from)) best = r;
  }
  return best;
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
  for (let d = 1; d <= dim; d++) {
    const day = `${month}-${String(d).padStart(2, "0")}`;
    if (day > lastDay) break;
    days++;
    const bal = balanceAt(live, day);
    if (bal.lte(0)) continue; // no interest on a zero or negative balance
    const factor = dailyFactor(rates, day, dim, dayCount);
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
    note: missingRate ? "No interest rate set for some days with a balance" : null,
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

export type ReturnToDate = {
  since: string; // first capital value date
  days: number; // calendar days from `since` to the as-of date, both included
  averageCapital: Dec; // average daily capital balance over those days (negative days count as zero)
  interestEarned: Dec | null; // interest due over the whole period, current month to date included
  periodReturn: Dec | null; // interestEarned ÷ averageCapital (not annualised)
  effectiveAnnual: Dec | null; // periodReturn × 365 ÷ days
};

/**
 * The client's effective return over the days their capital has been invested.
 * Money-weighted on daily balances, so deposits and withdrawals count only for the days they were held.
 * Null figures mean "cannot be computed" (no capital, or a month without a rate).
 */
export function returnToDate(rows: LedgerRow[], rates: RateRow[], asOf: string, dayCount: DayCount): ReturnToDate | null {
  const live = liveEntries(rows);
  const since = live.filter((e) => e.entry_type === "capital_in" && e.value_date <= asOf).map((e) => e.value_date).sort()[0];
  if (!since) return null;

  // Walk the days once, applying each entry on its value date.
  const deltas = new Map<string, Dec>();
  for (const e of live) {
    if (e.entry_type !== "capital_in" && e.entry_type !== "capital_out") continue;
    const signed = e.entry_type === "capital_in" ? new D(e.amount) : new D(e.amount).negated();
    deltas.set(e.value_date, (deltas.get(e.value_date) ?? new D(0)).plus(signed));
  }
  let bal = new D(0);
  for (const [d, v] of deltas) if (d < since) bal = bal.plus(v);
  let capitalDays = new D(0);
  let days = 0;
  const day = new Date(`${since}T00:00:00Z`);
  for (;;) {
    const iso = day.toISOString().slice(0, 10);
    if (iso > asOf) break;
    bal = bal.plus(deltas.get(iso) ?? 0);
    if (bal.gt(0)) capitalDays = capitalDays.plus(bal);
    days++;
    day.setUTCDate(day.getUTCDate() + 1);
  }
  const averageCapital = capitalDays.dividedBy(days);

  const sched = interestSchedule(rows, rates, asOf, dayCount);
  let interestEarned: Dec | null = new D(0);
  for (const m of sched) {
    if (m.due === null) { interestEarned = null; break; }
    interestEarned = interestEarned.plus(m.due);
  }
  const periodReturn = interestEarned && averageCapital.gt(0) ? interestEarned.dividedBy(averageCapital) : null;
  return {
    since,
    days,
    averageCapital: averageCapital.toDecimalPlaces(2, D.ROUND_HALF_UP),
    interestEarned,
    periodReturn,
    effectiveAnnual: periodReturn ? periodReturn.times(365).dividedBy(days) : null,
  };
}
