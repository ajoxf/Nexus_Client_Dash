import { redirect } from "next/navigation";
import { getViewer } from "@/lib/viewer";

export default async function Home() {
  const v = await getViewer();
  redirect(v.role === "client" ? "/account" : "/admin");
}
