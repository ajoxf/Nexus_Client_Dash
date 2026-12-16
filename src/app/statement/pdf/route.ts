import { NextResponse, type NextRequest } from "next/server";
import { requireStaff } from "@/lib/viewer";
import { getTimezone } from "@/lib/settings";
import { todayIn } from "@/lib/dates";
import { statementPdf } from "@/lib/statement-pdf";
import { statementParams } from "../params";
import { loadStatement } from "../load";

// PDF statement: STAFF ONLY (owner's decision: clients cannot download statements).
// Data is read with the caller's own session, so row-level security applies as well.
export async function GET(request: NextRequest) {
  await requireStaff();
  const today = todayIn(await getTimezone());
  const q = statementParams(request.nextUrl.searchParams, today);
  if (!q) return new NextResponse("Not found", { status: 404 });
  const data = await loadStatement(q.clientId, q.from, q.to, today);
  if (!data) return new NextResponse("Not found", { status: 404 });
  const { client, balance, from, st } = data;
  const pdf = await statementPdf(st, { clientName: client.display_name, reference: client.id.slice(0, 8).toUpperCase(), currency: balance.currency, issued: today, ledger: data.ledger });
  // File name carries an opaque reference, never the client's name.
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="nordstar-statement-${client.id.slice(0, 8)}-${from}-to-${q.to}.pdf"`,
      "cache-control": "private, no-store",
    },
  });
}
