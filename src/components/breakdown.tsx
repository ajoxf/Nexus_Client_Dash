import { formatDate, formatMonth } from "@/lib/dates";
import { D, formatAmount, formatPercent, formatRate, type Dec, type RateBasis } from "@/lib/money";
import type { DayCount, InterestStep, MonthInterest } from "@/lib/interest";
import type { MonthReturn } from "@/lib/returns";


export const dateRange = (from: string, to: string) => (from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`);
const pct = (rate: InterestStep["rate"]) => (rate ? `${rate.times(100).toDecimalPlaces(4).toString()}%` : "—");

/** Show a Rate column: how the rate is stored for the day count, and the basis the admin shows rates on. */
export type RateShown = { dayCount: DayCount; basis: RateBasis };
/** A step's rate (annual for actual_365, monthly for month) on the admin's chosen basis, e.g. "12.00% p.a.". */
const showRate = (r: Dec | null, how: RateShown) =>
  r === null ? "—" : formatRate(how.dayCount === "actual_365" ? { monthly_rate: null, annual_rate: r.toString() } : { monthly_rate: r.toString() }, how.basis);

function Change({ c, same = "Brought forward" }: { c: Dec; same?: string }) {
  if (c.isZero()) return <span className="text-slate-400">{same}</span>;
  return c.gt(0) ? <>Deposit +{formatAmount(c)}</> : <span className="text-red-800">Withdrawal −{formatAmount(c.abs())}</span>;
}

const cell = "num whitespace-nowrap px-2 py-1.5 text-right";
const head = "whitespace-nowrap px-2 py-1.5 text-right font-normal";

/**
 * Each run of days at one balance and the interest it earned (accrued, day by day), then how the interest paid for
 * the month turns into the return. Without a rate the Interest column shows "—".
 */
export function ReturnBreakdown({ m, acc, rate }: { m: MonthReturn; acc?: MonthInterest; own?: boolean; rate?: RateShown }) {
  type Line = { from: string; to: string; days: number; balance: Dec; change: Dec; interest: Dec | null; rate: Dec | null };
  // One line per run of days at one balance. Without a Rate column a rate change part-way through is merged, not
  // shown as its own line; with one, a new rate starts a new line (its Change is left blank).
  const steps: Line[] = [];
  for (const s of acc && acc.steps.length ? acc.steps : m.steps.map((x) => ({ ...x, interest: null, rate: null }))) {
    const last = steps[steps.length - 1];
    const sameRate = !rate || (last && (last.rate === null ? s.rate === null : s.rate !== null && last.rate.eq(s.rate)));
    if (last && s.change.isZero() && last.balance.eq(s.balance) && sameRate) {
      last.to = s.to;
      last.days += s.days;
      last.interest = last.interest && s.interest ? last.interest.plus(s.interest) : null;
    } else steps.push({ ...s });
  }
  if (steps.length === 0) return <p className="text-xs text-slate-500">No balance this month.</p>;
  const total = acc?.due ?? null;
  // "(10,000.00 × 8 + 210,000.00 × 8)": the money invested, each amount for the days it was held.
  const held = `(${m.steps.map((s) => `${formatAmount(s.balance)} × ${s.days}`).join(" + ")})`;
  return (
    <div className="space-y-2 text-xs text-slate-600">
      <table className="w-full max-w-2xl">
        <thead>
          <tr className="border-b border-slate-200 text-left text-slate-500">
            <th className="py-1.5 pr-2 font-normal">Dates</th>
            <th className={head}>Change</th>
            <th className={head}>Balance</th>
            {rate && <th className={head}>Rate</th>}
            <th className={head}>Days</th>
            <th className={`${head} pr-0`}>Interest accrued</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((s, i) => (
            <tr key={s.from} className="border-b border-slate-100">
              <td className="whitespace-nowrap py-1.5 pr-2">{dateRange(s.from, s.to)}</td>
              <td className={cell}><Change c={s.change} same={i === 0 ? "Brought forward" : ""} /></td>
              <td className={cell}>{formatAmount(s.balance)}</td>
              {rate && <td className={cell}>{showRate(s.rate, rate)}</td>}
              <td className={cell}>{s.days}</td>
              <td className={`${cell} pr-0`}>{formatAmount(s.interest)}</td>
            </tr>
          ))}
          <tr className="font-medium text-slate-700">
            <td className="py-1.5 pr-2">Total</td>
            <td />
            <td />
            {rate && <td />}
            <td className={cell}>{steps.reduce((a, s) => a + s.days, 0)}</td>
            <td className={`${cell} pr-0`}>{formatAmount(total)}</td>
          </tr>
        </tbody>
      </table>
      <ul className="space-y-0.5">
        <li>
          Interest accrued = balance × rate × days, for each line{m.status === "in_progress" ? `, up to today` : ""}.
          {" "}Paid out for {formatMonth(m.month)}: <span className="font-medium text-slate-800">{formatAmount(m.paid)}</span>.
          {!acc?.due && " \u201c—\u201d: no interest rate is set for these days yet."}
        </li>
        {m.monthReturn && m.annualised ? (
          <>
            <li>
              Monthly return = {formatAmount(m.paid)} paid ÷ {held} × {m.days} days in the month ={" "}
              <span className="font-medium text-slate-800">{formatPercent(m.monthReturn)}</span>
            </li>
            <li>
              Yearly return = {formatAmount(m.paid)} paid ÷ {held} × 365 days ={" "}
              <span className="font-medium text-slate-800">{formatPercent(m.annualised, "a year")}</span>
            </li>
          </>
        ) : (
          <li>Monthly and yearly return are worked out from the interest paid out, once the month is over and paid.</li>
        )}
      </ul>
    </div>
  );
}

/** Staff view: interest due for each run of days = balance × rate × days. */
export function InterestBreakdown({ steps, dayCount, daysInMonth }: { steps: InterestStep[]; dayCount: DayCount; daysInMonth: number }) {
  if (steps.length === 0) return <p className="text-xs text-slate-500">No balance this month, so no interest.</p>;
  const per = dayCount === "actual_365" ? "a year ÷ 365" : `a month ÷ ${daysInMonth}`;
  const total = steps.every((s) => s.interest) ? steps.reduce((a, s) => a.plus(s.interest!), new D(0)) : null;
  return (
    <table className="w-full max-w-3xl text-xs text-slate-600">
      <thead>
        <tr className="border-b border-slate-200 text-left text-slate-500">
          <th className="py-1.5 pr-2 font-normal">Dates</th>
          <th className={head}>Change</th>
          <th className={head}>Balance</th>
          <th className={head}>Rate</th>
          <th className={head}>Days</th>
          <th className={`${head} pr-0`}>Interest</th>
        </tr>
      </thead>
      <tbody>
        {steps.map((s, i) => (
          <tr key={s.from} className="border-b border-slate-100">
            <td className="whitespace-nowrap py-1.5 pr-2">{dateRange(s.from, s.to)}</td>
            <td className={cell}><Change c={s.change} same={i === 0 ? "Brought forward" : ""} /></td>
            <td className={cell}>{formatAmount(s.balance)}</td>
            <td className={cell}>{s.rate ? `${pct(s.rate)} ${per}` : "No rate set"}</td>
            <td className={cell}>{s.days}</td>
            <td className={`${cell} pr-0`}>{formatAmount(s.interest)}</td>
          </tr>
        ))}
        <tr className="font-medium text-slate-700">
          <td className="py-1.5 pr-2">Total</td>
          <td />
          <td />
          <td />
          <td className={cell}>{steps.reduce((a, s) => a + s.days, 0)}</td>
          <td className={`${cell} pr-0`}>{formatAmount(total)}</td>
        </tr>
      </tbody>
    </table>
  );
}


