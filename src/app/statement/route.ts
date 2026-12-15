import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/viewer";
import { createClient } from "@/lib/supabase/server";
import { getBalance, getLedger } from "@/lib/data";
import { formatDateTime, todayGST } from "@/lib/dates";
import { csvRow } from "@/lib/csv";
import { ENTRY_LABEL } from "@/components/ui";

// CSV statement. Clients always get their own; staff pass ?client=<id>.
// Data is read with the caller's own session, so row-level security applies.
export async function GET(request: NextRequest) {
  const viewer = await getViewer();
  const requested = request.nextUrl.searchParams.get("client");
  const clientId = viewer.role === "client" ? viewer.clientId : requested;
  if (!clientId || !/^[0-9a-f-]{36}$/i.test(clientId)) return new NextResponse("Not found", { status: 404 });

  const sb = await createClient();
  const [balance, ledger] = await Promise.all([getBalance(sb, clientId), getLedger(sb, clientId)]);
  if (!balance) return new NextResponse("Not found", { status: 404 });

  const asc = [...ledger].reverse();
  const lines = [
    csvRow(["Nexus statement"]),
    csvRow(["As of", formatDateTime(new Date())]),
    csvRow(["Currency", balance.currency]),
    csvRow(["Capital balance", balance.balance]),
    csvRow(["Total paid in", balance.capital_in_total]),
    csvRow(["Total withdrawn", balance.capital_out_total]),
    csvRow(["Interest paid to date", balance.interest_paid_total]),
    "",
    csvRow(["Value date", "Type", "Amount", "Currency", "Interest for month", "Status", "Details", "Entry reference", "Recorded (GST)"]),
    ...asc.map((r) =>
      csvRow([
        r.value_date,
        ENTRY_LABEL[r.entry_type],
        r.amount,
        r.currency,
        r.interest_month ? r.interest_month.slice(0, 7) : "",
        r.entry_type === "reversal" ? `Cancels ${r.reverses_id}` : r.reversed_by_id ? "Cancelled by a correction" : "",
        r.description ?? "",
        r.id,
        formatDateTime(r.created_at),
      ]),
    ),
  ];
  return new NextResponse("﻿" + lines.join("\r\n") + "\r\n", {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="nexus-statement-${todayGST()}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
