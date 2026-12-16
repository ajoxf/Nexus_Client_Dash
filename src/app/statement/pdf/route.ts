import { NextResponse, type NextRequest } from "next/server";
import { requireStaff } from "@/lib/viewer";
import { getTimezone } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { getBalance, getClient, getLedger } from "@/lib/data";
import { todayIn } from "@/lib/dates";
import { buildStatement } from "@/lib/statement";
import { statementPdf } from "@/lib/statement-pdf";
import { statementParams } from "../params";

// PDF statement: STAFF ONLY (owner's decision: clients cannot download statements).
// Data is read with the caller's own session, so row-level security applies as well.
export async function GET(request: NextRequest) {
  await requireStaff();
  const today = todayIn(await getTimezone());
  const sb = await createClient();
  const q = statementParams(request.nextUrl.searchParams, today);
  if (!q) return new NextResponse("Not found", { status: 404 });
  const [client, balance, ledger] = await Promise.all([getClient(sb, q.clientId), getBalance(sb, q.clientId), getLedger(sb, q.clientId)]);
  if (!client || !balance) return new NextResponse("Not found", { status: 404 });

  const from = q.from ?? ledger.map((r) => r.value_date).sort()[0] ?? today;
  const st = buildStatement([...ledger].reverse(), from, q.to);
  const pdf = await statementPdf(st, { clientName: client.display_name, reference: client.id.slice(0, 8).toUpperCase(), currency: balance.currency, issued: today });
  // File name carries an opaque reference, never the client's name.
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="nexus-statement-${client.id.slice(0, 8)}-${from}-to-${q.to}.pdf"`,
      "cache-control": "private, no-store",
    },
  });
}
