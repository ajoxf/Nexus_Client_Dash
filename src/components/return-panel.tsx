import { Card, Stat, StatGrid } from "./ui";
import { formatDate } from "@/lib/dates";
import { formatAmount, formatPercent } from "@/lib/money";
import type { DayCount, ReturnToDate } from "@/lib/interest";

/** Effective return on the client's capital over the days it has been invested. Same panel for client and staff. */
export function ReturnPanel({ r, currency, today, dayCount, own }: { r: ReturnToDate | null; currency: string; today: string; dayCount: DayCount; own: boolean }) {
  return (
    <Card title={own ? "Your return to date" : "Return to date"} className="mt-8">
      {!r ? (
        <p className="text-sm text-slate-500">No capital yet.</p>
      ) : (
        <>
          <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Invested since" value={formatDate(r.since)} sub={`${r.days.toLocaleString("en-US")} days to ${formatDate(today)}`} />
            <Stat label={`Average capital (${currency})`} value={formatAmount(r.averageCapital)} sub={`Daily average over ${r.days.toLocaleString("en-US")} days`} />
            <Stat label={`Interest earned (${currency})`} value={formatAmount(r.interestEarned)} sub="Paid and still to pay, this month to date included" />
            <Stat
              emphasis
              label="Effective return"
              value={formatPercent(r.effectiveAnnual, "p.a.")}
              sub={r.periodReturn ? `${formatPercent(r.periodReturn)} over ${r.days.toLocaleString("en-US")} days` : "Cannot be calculated: a month has no rate"}
            />
          </StatGrid>
          <p className="mt-3 text-xs text-slate-500">
            Effective return = interest earned ÷ average capital, then × 365 ÷ {r.days.toLocaleString("en-US")} days to give a
            yearly figure. Deposits and withdrawals count only for the days the money was held.
            {dayCount === "actual_365"
              ? " Interest is counted on actual days ÷ 365."
              : " Interest is counted as the monthly rate ÷ days in the month, so short months annualise higher."}
            {" "}Simple interest, not compounded.
          </p>
        </>
      )}
    </Card>
  );
}
