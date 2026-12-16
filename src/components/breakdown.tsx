import { formatDate, formatMonth } from "@/lib/dates";
import { D, formatAmount, formatPercent, type Dec } from "@/lib/money";
import type { DayCount, InterestStep } from "@/lib/interest";
import { shareInterest, type MonthReturn } from "@/lib/returns";


export const dateRange = (from: string, to: string) => (from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`);
const pct = (rate: InterestStep["rate"]) => (rate ? `${rate.times(100).toDecimalPlaces(4).toString()}%` : "—");

function Change({ c, same = "Brought forward" }: { c: Dec; same?: string }) {
  if (c.isZero()) return <span className="text-slate-400">{same}</span>;
  return c.gt(0) ? <>Deposit +{formatAmount(c)}</> : <span className="text-red-800">Withdrawal −{formatAmount(c.abs())}</span>;
}

const cell = "num whitespace-nowrap px-2 py-1.5 text-right";
const head = "whitespace-nowrap px-2 py-1.5 text-right font-normal";

/** Client view: the balance held on each run of days, and how interest received turns into the return. */
export function ReturnBreakdown({ m, own }: { m: MonthReturn; own: boolean }) {
  if (m.steps.length === 0) return <p className="text-xs text-slate-500">No balance this month.</p>;
  const paid = m.status === "paid";
  const shares = paid ? shareInterest(m.paid, m.steps) : null;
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
            <th className={head}>Days</th>
            <th className={`${head} pr-0`}>Interest</th>
          </tr>
        </thead>
        <tbody>
          {m.steps.map((s, i) => (
            <tr key={s.from} className="border-b border-slate-100">
              <td className="whitespace-nowrap py-1.5 pr-2">{dateRange(s.from, s.to)}</td>
              <td className={cell}><Change c={s.change} /></td>
              <td className={cell}>{formatAmount(s.balance)}</td>
              <td className={cell}>{s.days}</td>
              <td className={`${cell} pr-0`}>{shares ? formatAmount(shares[i]) : "—"}</td>
            </tr>
          ))}
          <tr className="font-medium text-slate-700">
            <td className="py-1.5 pr-2">Total</td>
            <td />
            <td />
            <td className={cell}>{m.steps.reduce((a, s) => a + s.days, 0)}</td>
            <td className={`${cell} pr-0`}>{paid ? formatAmount(m.paid) : "—"}</td>
          </tr>
        </tbody>
      </table>
      {m.monthReturn && m.annualised ? (
        <ul className="space-y-0.5">
          <li>
            Each line&rsquo;s interest is its share of the {formatAmount(m.paid)} {own ? "received" : "paid"}: the more money and the more days, the larger the share.
          </li>
          <li>
            Monthly return = {formatAmount(m.paid)} ÷ {held} × {m.days} days in the month ={" "}
            <span className="font-medium text-slate-800">{formatPercent(m.monthReturn)}</span>
          </li>
          <li>
            Yearly return = {formatAmount(m.paid)} ÷ {held} × 365 days ={" "}
            <span className="font-medium text-slate-800">{formatPercent(m.annualised, "a year")}</span>
          </li>
        </ul>
      ) : (
        <p>
          Interest shows &ldquo;—&rdquo; until the interest for {formatMonth(m.month)} is {own ? "paid to you" : "paid (entered as Interest paid)"}.
          It is then shared across these lines, and the return is worked out.
          {!own && " For the amount due at the client's rate, see \u201cInterest due at the rate\u201d below."}
        </p>
      )}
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
            <td className={cell}><Change c={s.change} same={i > 0 && steps[i - 1].balance.eq(s.balance) ? "Rate changed" : "Brought forward"} /></td>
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


