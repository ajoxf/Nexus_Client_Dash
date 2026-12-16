"use server";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/components/forms";

export async function requestReset(_: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim();
  if (email) {
    const supabase = await createClient();
    await supabase.auth.resetPasswordForEmail(email); // result deliberately ignored
  }
  // Same answer whether or not the address has an account.
  return { ok: "If that address has a Nordstar Access login, we have emailed it a link to reset the password." };
}
