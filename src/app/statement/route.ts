import { NextResponse, type NextRequest } from "next/server";
import { requireStaff } from "@/lib/viewer";
import { getTimezone } from "@/lib/settings";
import { formatDate, formatDateTime, formatMonth, todayIn, tzLabel } from "@/lib/dates";
import { lineDetails, statementLabel } from "@/lib/statement";
import type { Dec } from "@/lib/money";
import { statementParams } from "./params";
import { loadStatement } from "./load";
import { csvRow } from "@/lib/csv";

// CSV statement: STAFF ONLY (owner's decision: clients cannot download statements).
// Bank-statement layout, the same as the Transactions table: Debit / Credit / Balance, interest accrued included.
// Data is read with the caller's own session, so row-level security applies as well.
export async function GET(request: NextRequest) {
  await requireStaff(); // clients are redirected away and never receive a file
  const tz = await getTimezone();
  const today = todayIn(tz);
  const q = statementParams(request.nextUrl.searchParams, today);
  if (!q) return new NextResponse("Not found", { status: 404 });
  const clientId = q.clientId;
  const data = await loadStatement(clientId, q.from, q.to, today);
  if (!data) return new NextResponse("Not found", { status: 404 });
  const { balance, ledger, from, st } = data;
  const money = (d: Dec | null) => (d === null ? "—" : d.toFixed(2));
  const pct = (d: Dec | null) => (d ? d.times(100).toFixed(2) : "—");
  const lines = [
    csvRow(["Nordstar Access statement"]),
    csvRow(["Period", `${formatDate(from)} to ${formatDate(q.to)}`]),
    csvRow(["Issued", formatDateTime(new Date(), tz)]),
    csvRow(["Currency", balance.currency]),
    csvRow(["Opening balance", money(st.opening)]),
    csvRow(["Deposits", st.paidIn.toFixed(2)]),
    csvRow(["Withdrawals", st.withdrawn.toFixed(2)]),
    csvRow(["Interest accrued", money(st.interestAccrued)]),
    csvRow(["Interest paid out", st.interestPaid.toFixed(2)]),
    csvRow(["Closing balance", money(st.closing)]),
    csvRow(["of which capital", st.capitalClosing.toFixed(2)]),
    csvRow(["of which interest not yet paid out", money(st.interestUnpaid)]),
    ...(st.interestSoFar
      ? [csvRow([`Interest for ${formatMonth(`${st.interestSoFar.month}-01`)} so far (to ${formatDate(st.interestSoFar.to)}), added at the month end`, money(st.interestSoFar.amount)])]
      : []),
    csvRow(["Total return (%)", pct(st.ret.periodReturn)]),
    csvRow(["Yearly return (%)", pct(st.ret.annualised)]),
    csvRow(["Balance = deposits - withdrawals + interest accrued - interest paid out. Interest is added at the end of each month."]),
    "",
    csvRow(["Date", "Type", "Details", "Debit", "Credit", "Balance", "Currency", "Entry reference", `Recorded (${tzLabel(tz)})`]),
    ...st.lines.map((l) => {
      const full = l.row ? ledger.find((x) => x.id === l.row!.id) : undefined;
      return csvRow([
        l.date,
        statementLabel(l.type),
        lineDetails(l, ledger),
        l.debit?.toFixed(2) ?? "",
        l.unmeasured ? "—" : l.credit?.toFixed(2) ?? "",
        money(l.balanceAfter),
        balance.currency,
        l.row ? l.row.id : "worked out, not a stored entry",
        full ? formatDateTime(full.created_at, tz) : "",
      ]);
    }),
  ];
  return new NextResponse("﻿" + lines.join("\r\n") + "\r\n", {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="nordstar-statement-${clientId.slice(0, 8)}-${from}-to-${q.to}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
