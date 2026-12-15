import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const url = request.nextUrl.clone(); // keeps the host the browser used
  url.pathname = "/login";
  url.search = `?m=${request.nextUrl.searchParams.get("reason") === "no-access" ? "no-access" : "signed-out"}`;
  return NextResponse.redirect(url);
}
