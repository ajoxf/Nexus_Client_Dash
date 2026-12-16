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
  if (error) return { error: "This link is invalid or has expired. Please ask Nordstar for a new one." };
  // Someone who already has an authenticator must enter its code before the password can change
  // (the auth server enforces this). New logins choose a password first, then set up the authenticator.
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect("/mfa?then=password");
  redirect("/set-password");
}
