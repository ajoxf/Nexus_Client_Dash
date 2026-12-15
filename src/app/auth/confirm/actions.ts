"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/components/forms";

export async function confirmLink(_: FormState, fd: FormData): Promise<FormState> {
  const token_hash = String(fd.get("token_hash") ?? "");
  const type = String(fd.get("type") ?? "");
  if (!token_hash || (type !== "invite" && type !== "recovery")) return { error: "This link is not valid." };
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash });
  if (error) return { error: "This link is invalid or has expired. Please ask Nexus for a new one." };
  redirect("/set-password");
}
