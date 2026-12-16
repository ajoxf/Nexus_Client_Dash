// Fund-level figures for the admin dashboard, built from every client's ledger and rates.
// The book is run like debt: clients lend capital (principal) and are paid interest at their rate.
//
// - AUM on a day = Σ client balances (capital in − withdrawals) with value date ≤ that day.
//   Reversed entries and their reversals are ignored, as in the client figures.
// - Interest due per month = Σ of each client's due (daily-balance method, see interest.ts).
//   If any client's month cannot be computed (no rate), the total is null ("—"), never a partial sum.
// - Interest paid per month is attributed to the month it is FOR (interest_month), so due and paid line up.
// - Weighted average rate = Σ(balance × monthly rate) ÷ Σ balance over clients with a positive balance
//   on the as-of day; null if any of them has no rate. Annual figures are simple: × 12.
import { D, type Dec } from "./money";
import { interestSchedule, liveEntries, monthlyRateOf, type DayCount, type LedgerRow, type MonthInterest, type RateRow } from "./interest";
import { daysInMonth, monthsBetween } from "./dates";

/** closed: the account was closed. Its history still counts in past months; it raises no payable alerts. */
export type ClientBook = { id: string; name: string; ledger: LedgerRow[]; rates: RateRow[]; closed?: boolean };

export type FundMonth = {
  month: string; // YYYY-MM
  partial: boolean; // month containing the as-of date
  opening: Dec; // AUM at the end of the previous month
  capitalIn: Dec;
  capitalOut: Dec;
  closing: Dec; // AUM at month end, or on the as-of date for the current month
  interestDue: Dec | null;
  interestPaid: Dec;
  interestOutstanding: Dec | null; // due − paid; null when due is unknown
};

export type Holding = { id: string; name: string; balance: Dec; share: Dec | null; monthlyRate: Dec | null };

/** Interest owed to one client for finished months (an alert on the dashboard). */
export type Payable = {
  id: string;
  name: string;
  amount: Dec | null; // net still to pay over all finished months; null when a month cannot be computed (no rate)
  months: { month: string; outstanding: Dec | null }[]; // oldest first
  payableSince: string; // the day after the oldest unpaid month ended (YYYY-MM-DD)
};

export type FundSummary = {
  asOf: string;
  aum: Dec;
  holdings: Holding[]; // positive balances, largest first
  clientsWithCapital: number;
  weightedMonthlyRate: Dec | null;
  annualInterestRunRate: Dec | null; // Σ balance × monthly rate × 12, at today's balances and rates
  accruedThisMonth: Dec | null;
  payable: Dec | null; // Σ of each client's net unpaid interest for finished months, where above zero
  payables: Payable[]; // clients with interest to pay, largest first; unknown amounts first
  ytd: { capitalIn: Dec; capitalOut: Dec; netFlow: Dec; interestPaid: Dec; interestDue: Dec | null };
  months: FundMonth[]; // oldest first, up to `monthsBack` months ending with the as-of month
};

const ZERO = () => new D(0);

function balanceOn(live: LedgerRow[], day: string): Dec {
  let b = ZERO();
  for (const e of live) {
    if (e.value_date > day) continue;
    if (e.entry_type === "capital_in") b = b.plus(e.amount);
    else if (e.entry_type === "capital_out") b = b.minus(e.amount);
  }
  return b;
}

function rateOn(rates: RateRow[], day: string): Dec | null {
  let best: RateRow | null = null;
  let first: RateRow | null = null;
  for (const r of rates) {
    if (r.effective_from <= day && (!best || r.effective_from > best.effective_from)) best = r;
    if (!first || r.effective_from < first.effective_from) first = r;
  }
  const use = best ?? first; // before the first rate's date, the first rate applies (as in interest.ts)
  return use ? monthlyRateOf(use) : null;
}

function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(daysInMonth(y, m)).padStart(2, "0")}`;
}

function prevMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** Sum that stays null if any part is null (an unmeasured part makes the total unmeasured). */
function sumKnown(xs: (Dec | null | undefined)[]): Dec | null {
  let s = ZERO();
  for (const x of xs) {
    if (x === null || x === undefined) return null;
    s = s.plus(x);
  }
  return s;
}

export function fundSummary(books: ClientBook[], asOf: string, dayCount: DayCount, monthsBack = 12): FundSummary {
  const asOfMonth = asOf.slice(0, 7);
  const lives = books.map((b) => ({ ...b, live: liveEntries(b.ledger) }));
  const schedules = new Map<string, Map<string, MonthInterest>>(
    books.map((b) => [b.id, new Map(interestSchedule(b.ledger, b.rates, asOf, dayCount).map((m) => [m.month, m]))]),
  );

  // Month range: the last `monthsBack` months, but not before the first entry.
  const firstDate = lives.flatMap((b) => b.live.map((e) => e.value_date)).sort()[0];
  let start = asOfMonth;
  for (let i = 1; i < monthsBack; i++) start = prevMonth(start);
  if (firstDate && firstDate.slice(0, 7) > start) start = firstDate.slice(0, 7);
  const range = firstDate ? monthsBetween(start, asOf) : [];

  const monthFigures = (month: string): FundMonth => {
    const partial = month === asOfMonth;
    const end = partial ? asOf : monthEnd(month);
    const openDay = monthEnd(prevMonth(month));
    let opening = ZERO(), closing = ZERO(), capitalIn = ZERO(), capitalOut = ZERO(), interestPaid = ZERO();
    const dues: (Dec | null)[] = [];
    for (const b of lives) {
      opening = opening.plus(balanceOn(b.live, openDay));
      closing = closing.plus(balanceOn(b.live, end));
      for (const e of b.live) {
        if (e.value_date.slice(0, 7) === month && e.value_date <= end) {
          if (e.entry_type === "capital_in") capitalIn = capitalIn.plus(e.amount);
          if (e.entry_type === "capital_out") capitalOut = capitalOut.plus(e.amount);
        }
      }
      const s = schedules.get(b.id)?.get(month);
      // A client with no schedule row for this month had no capital yet: nothing due.
      dues.push(s ? s.due : ZERO());
      interestPaid = interestPaid.plus(s ? s.paid : ZERO());
    }
    const interestDue = sumKnown(dues);
    return {
      month, partial, opening, capitalIn, capitalOut, closing, interestDue, interestPaid,
      interestOutstanding: interestDue ? interestDue.minus(interestPaid) : null,
    };
  };
  const months = range.map(monthFigures);

  // Today's book.
  const holdingsAll = lives.map((b) => ({ id: b.id, name: b.name, balance: balanceOn(b.live, asOf), monthlyRate: rateOn(b.rates, asOf) }));
  const aum = holdingsAll.reduce((a, h) => a.plus(h.balance), ZERO());
  const positive = holdingsAll.filter((h) => h.balance.gt(0));
  const positiveTotal = positive.reduce((a, h) => a.plus(h.balance), ZERO());
  const holdings: Holding[] = positive
    .map((h) => ({ ...h, share: positiveTotal.gt(0) ? h.balance.dividedBy(positiveTotal) : null }))
    .sort((a, b) => b.balance.comparedTo(a.balance) || a.name.localeCompare(b.name));

  const rateKnown = positive.every((h) => h.monthlyRate !== null);
  const monthlyCost = rateKnown ? positive.reduce((a, h) => a.plus(h.balance.times(h.monthlyRate as Dec)), ZERO()) : null;
  const weightedMonthlyRate = monthlyCost && positiveTotal.gt(0) ? monthlyCost.dividedBy(positiveTotal) : null;
  const annualInterestRunRate = monthlyCost ? monthlyCost.times(12).toDecimalPlaces(2, D.ROUND_HALF_UP) : null;

  // Alerts: per client, the net interest still to pay for finished months (over- and under-payments offset).
  // A client is listed when that net is above zero, or cannot be computed. An overpaid client (net below zero)
  // is not listed and adds nothing to the total payable.
  const payables: Payable[] = [];
  for (const b of books) {
    if (b.closed) continue;
    const done = [...(schedules.get(b.id)?.values() ?? [])].filter((m) => !m.partial).sort((x, y) => (x.month < y.month ? -1 : 1));
    const net = sumKnown(done.map((m) => m.outstanding));
    if (net !== null && !net.gt(0)) continue;
    const open = done.filter((m) => m.outstanding === null || m.outstanding.gt(0));
    if (open.length === 0) continue;
    const [y, mo] = open[0].month.split("-").map(Number);
    const next = mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, "0")}-01`;
    payables.push({
      id: b.id, name: b.name, amount: net,
      months: open.map((m) => ({ month: m.month, outstanding: m.outstanding })), payableSince: next,
    });
  }
  payables.sort((a, b) => (a.amount === null ? -1 : b.amount === null ? 1 : b.amount.comparedTo(a.amount)) || a.name.localeCompare(b.name));

  // Total payable now = Σ of those clients' net amounts; unknown if any client's is unknown.
  const payable = sumKnown(payables.map((p) => p.amount));
  const accruedThisMonth = sumKnown(books.map((b) => schedules.get(b.id)?.get(asOfMonth)?.due ?? ZERO()));

  // Year to date (calendar year of the as-of date), from the full history, not only the chart range.
  const year = asOf.slice(0, 4);
  const ytdMonths = firstDate ? monthsBetween(`${year}-01`, asOf).filter((m) => m >= firstDate.slice(0, 7)).map(monthFigures) : [];
  const ytdIn = ytdMonths.reduce((a, m) => a.plus(m.capitalIn), ZERO());
  const ytdOut = ytdMonths.reduce((a, m) => a.plus(m.capitalOut), ZERO());

  return {
    asOf,
    aum,
    holdings,
    clientsWithCapital: positive.length,
    weightedMonthlyRate,
    annualInterestRunRate,
    accruedThisMonth,
    payable,
    payables,
    ytd: {
      capitalIn: ytdIn,
      capitalOut: ytdOut,
      netFlow: ytdIn.minus(ytdOut),
      interestPaid: ytdMonths.reduce((a, m) => a.plus(m.interestPaid), ZERO()),
      interestDue: sumKnown(ytdMonths.map((m) => m.interestDue)),
    },
    months,
  };
}
