import { redirect } from "next/navigation";
import { AuthCard } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { Enroll } from "./enroll";
import { Verify } from "./verify";

export default async function MfaPage({ searchParams }: { searchParams: Promise<{ then?: string }> }) {
  const thenPassword = (await searchParams).then === "password";
  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) redirect("/login");
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === "aal2") redirect(thenPassword ? "/set-password" : "/");
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = factors?.totp[0];
  return totp ? (
    <AuthCard title="Two-step verification">
      <Verify factorId={totp.id} thenPassword={thenPassword} />
    </AuthCard>
  ) : (
    <AuthCard title="Set up two-step verification">
      <Enroll />
    </AuthCard>
  );
}
