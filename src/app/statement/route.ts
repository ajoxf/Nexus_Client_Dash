import { NextResponse, type NextRequest } from "next/server";
import { requireStaff } from "@/lib/viewer";
import { getTimezone } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { getBalance, getLedger } from "@/lib/data";
import { formatDate, formatDateTime, todayIn, tzLabel } from "@/lib/dates";
import { buildStatement } from "@/lib/statement";
import { statementParams } from "./params";
import { csvRow } from "@/lib/csv";
import { ENTRY_LABEL } from "@/components/ui";

// CSV statement: STAFF ONLY (owner's decision: clients cannot download statements).
// Data is read with the caller's own session, so row-level security applies as well.
export async function GET(request: NextRequest) {
  await requireStaff(); // clients are redirected away and never receive a file
  const tz = await getTimezone();
  const today = todayIn(tz);
  const q = statementParams(request.nextUrl.searchParams, today);
  if (!q) return new NextResponse("Not found", { status: 404 });
  const clientId = q.clientId;

  const sb = await createClient();
  const [balance, ledger] = await Promise.all([getBalance(sb, clientId), getLedger(sb, clientId)]);
  if (!balance) return new NextResponse("Not found", { status: 404 });

  const from = q.from ?? ledger.map((r) => r.value_date).sort()[0] ?? today;
  const st = buildStatement([...ledger].reverse(), from, q.to);
  const lines = [
    csvRow(["Nexus statement"]),
    csvRow(["Period", `${formatDate(from)} to ${formatDate(q.to)}`]),
    csvRow(["Issued", formatDateTime(new Date(), tz)]),
    csvRow(["Currency", balance.currency]),
    csvRow(["Opening capital balance", st.opening.toFixed(2)]),
    csvRow(["Capital paid in", st.paidIn.toFixed(2)]),
    csvRow(["Withdrawals", st.withdrawn.toFixed(2)]),
    csvRow(["Closing capital balance", st.closing.toFixed(2)]),
    csvRow(["Interest paid in the period", st.interestPaid.toFixed(2)]),
    csvRow(["Interest paid for the months in the period", st.ret.interestPaid.toFixed(2)]),
    csvRow(["Return for the period (%)", st.ret.periodReturn ? st.ret.periodReturn.times(100).toFixed(2) : "—"]),
    csvRow(["Return per annum (%)", st.ret.annualised ? st.ret.annualised.times(100).toFixed(2) : "—"]),
    "",
    csvRow(["Value date", "Type", "Amount", "Currency", "Interest for month", "Capital balance after", "Status", "Details", "Entry reference", `Recorded (${tzLabel(tz)})`]),
    ...st.lines.map(({ row: r, balanceAfter }) => {
      const full = ledger.find((x) => x.id === r.id)!;
      return csvRow([
        r.value_date,
        ENTRY_LABEL[r.entry_type],
        r.amount,
        full.currency,
        r.interest_month ? r.interest_month.slice(0, 7) : "",
        balanceAfter.toFixed(2),
        r.entry_type === "reversal" ? `Cancels ${r.reverses_id}` : r.reversed_by_id ? "Cancelled by a correction" : "",
        r.description ?? "",
        r.id,
        formatDateTime(full.created_at, tz),
      ]);
    }),
  ];
  return new NextResponse("﻿" + lines.join("\r\n") + "\r\n", {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="nexus-statement-${clientId.slice(0, 8)}-${from}-to-${q.to}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
