import { redirect } from "next/navigation";
import { getViewer } from "@/lib/viewer";

export default async function Home() {
  const v = await getViewer();
  // Admin lands on the fund dashboard; the accountant on the client list.
  redirect(v.role === "client" ? "/account" : v.role === "admin" ? "/admin/dashboard" : "/admin");
}
