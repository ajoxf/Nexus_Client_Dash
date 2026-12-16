"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/components/forms";

export type Enrollment = { factorId: string; qr: string; secret: string } | { error: string };

/** Start setting up an authenticator app. Removes any half-finished set-up first. */
export async function startEnrollment(): Promise<Enrollment> {
  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) redirect("/login");
  const { data: factors } = await supabase.auth.mfa.listFactors();
  if (factors?.totp.length) return { error: "An authenticator app is already set up for this login." };
  for (const f of factors?.all ?? []) {
    if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: "Nordstar Access",
    friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}`,
  });
  if (error || !data) return { error: "Could not start the set-up. Please reload and try again." };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

/** Check a 6-digit code (both when finishing set-up and at every sign-in). */
export async function verifyCode(_: FormState, formData: FormData): Promise<FormState> {
  const factorId = String(formData.get("factorId") ?? "");
  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { error: "Enter the 6-digit code from your authenticator app." };
  const supabase = await createClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  if (!factors?.all.some((f) => f.id === factorId)) return { error: "Please reload the page and try again." };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { error: "That code is not right, or it has expired. Try the current code." };
  await supabase.rpc("record_login");
  redirect(formData.get("then") === "password" ? "/set-password" : "/");
}
